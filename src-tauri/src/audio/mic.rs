//! The default input device through cpal. The stream lives on its own
//! thread, so nothing here depends on whether a cpal `Stream` is `Send`.

use std::{
    sync::mpsc,
    thread::{self, JoinHandle},
};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};

use super::{AudioError, Capture, Format, Privacy, Result, Sink};

pub trait Microphone: Send + Sync {
    fn open(&self, sink: Sink) -> Result<Box<dyn Capture>>;
}

/// The system default input at its default format.
pub struct CpalMicrophone;

pub(crate) fn permission_blocked() -> bool {
    #[cfg(debug_assertions)]
    if std::env::var("SCRIBULAR_UITEST_MICROPHONE_PERMISSION").as_deref() == Ok("denied") {
        return true;
    }
    #[cfg(target_os = "macos")]
    {
        use objc2::{class, msg_send};
        use objc2_foundation::NSString;

        #[link(name = "AVFoundation", kind = "framework")]
        extern "C" {
            static AVMediaTypeAudio: &'static NSString;
        }

        const RESTRICTED: isize = 1;
        const DENIED: isize = 2;
        // AVFoundation takes its audio media type constant and returns an NSInteger enum.
        let status: isize = unsafe {
            msg_send![class!(AVCaptureDevice), authorizationStatusForMediaType: AVMediaTypeAudio]
        };
        matches!(status, RESTRICTED | DENIED)
    }
    #[cfg(not(target_os = "macos"))]
    false
}

/// The name of macOS's current default input device, read from CoreAudio
/// HAL metadata. No stream is opened, so this never prompts for microphone
/// access.
pub(crate) fn default_input_device_name() -> Option<String> {
    #[cfg(any(debug_assertions, test))]
    if let Ok(name) = std::env::var("SCRIBULAR_UITEST_MICROPHONE_NAME") {
        return non_empty(Some(name));
    }
    let device = cpal::default_host().default_input_device()?;
    non_empty(device.description().ok().map(|d| d.name().to_string()))
}

fn non_empty(name: Option<String>) -> Option<String> {
    name.map(|n| n.trim().to_string()).filter(|n| !n.is_empty())
}

impl Microphone for CpalMicrophone {
    fn open(&self, sink: Sink) -> Result<Box<dyn Capture>> {
        if permission_blocked() {
            return Err(AudioError::PermissionDenied(Privacy::Microphone));
        }
        let (ready_tx, ready_rx) = mpsc::channel();
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let lost = stop_tx.clone();
        let thread = thread::Builder::new().name("mic".into()).spawn(move || {
            let stream = match start(sink, lost) {
                Ok((stream, format)) => {
                    let _ = ready_tx.send(Ok(format));
                    stream
                }
                Err(e) => {
                    let _ = ready_tx.send(Err(e));
                    return;
                }
            };
            // Returns when `MicCapture` drops or the device is lost; either
            // way dropping the stream drops the sink, ending its writer.
            let _ = stop_rx.recv();
            drop(stream);
        })?;
        let format = ready_rx
            .recv()
            .map_err(|_| AudioError::Device("microphone thread exited".into()))?;
        let format = match format {
            Ok(format) => format,
            Err(e) => {
                let _ = thread.join();
                return Err(e);
            }
        };
        Ok(Box::new(MicCapture {
            format,
            stop: Some(stop_tx),
            thread: Some(thread),
        }))
    }
}

struct MicCapture {
    format: Format,
    stop: Option<mpsc::Sender<()>>,
    thread: Option<JoinHandle<()>>,
}

impl Capture for MicCapture {
    fn format(&self) -> Format {
        self.format
    }
}

impl Drop for MicCapture {
    fn drop(&mut self) {
        // The stream's error callback holds a sender too, so dropping this
        // one alone would not wake the thread.
        if let Some(stop) = self.stop.take() {
            let _ = stop.send(());
        }
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn device_error(e: cpal::Error) -> AudioError {
    match e.kind() {
        cpal::ErrorKind::PermissionDenied => AudioError::PermissionDenied(Privacy::Microphone),
        _ => AudioError::Device(e.to_string()),
    }
}

/// Errors after which the stream delivers nothing more. Glitches, reroutes
/// and refused real-time scheduling leave it running.
fn is_fatal(e: &cpal::Error) -> bool {
    !matches!(
        e.kind(),
        cpal::ErrorKind::Xrun | cpal::ErrorKind::DeviceChanged | cpal::ErrorKind::RealtimeDenied
    )
}

/// Starts the default input; a fatal stream error sends on `lost`.
fn start(sink: Sink, lost: mpsc::Sender<()>) -> Result<(cpal::Stream, Format)> {
    let device = cpal::default_host()
        .default_input_device()
        .ok_or(AudioError::NoInputDevice)?;
    let supported = device.default_input_config().map_err(device_error)?;
    let config = supported.config();
    let format = Format {
        sample_rate: config.sample_rate,
        channels: config.channels,
    };
    let stream = match supported.sample_format() {
        SampleFormat::F32 => build::<f32>(&device, config, sink, lost),
        SampleFormat::I16 => build::<i16>(&device, config, sink, lost),
        SampleFormat::I32 => build::<i32>(&device, config, sink, lost),
        other => {
            return Err(AudioError::Device(format!(
                "unsupported sample format {other:?}"
            )))
        }
    }
    .map_err(device_error)?;
    stream.play().map_err(device_error)?;
    Ok((stream, format))
}

fn build<T>(
    device: &cpal::Device,
    config: cpal::StreamConfig,
    mut sink: Sink,
    lost: mpsc::Sender<()>,
) -> std::result::Result<cpal::Stream, cpal::Error>
where
    T: SizedSample,
    f32: FromSample<T>,
{
    // Keep the capture clock running without mixing room speech into app-audio fixtures.
    #[cfg(debug_assertions)]
    let mute = std::env::var("SCRIBULAR_UITEST_MUTE_MIC").as_deref() == Ok("1");
    let mut buf = Vec::new();
    device.build_input_stream::<T, _, _>(
        config,
        move |data: &[T], _| {
            buf.clear();
            buf.extend(data.iter().map(|&s| s.to_sample::<f32>()));
            #[cfg(debug_assertions)]
            if mute {
                buf.fill(0.0);
            }
            sink.push(&buf);
        },
        move |e| {
            crate::diag::log::log(
                if is_fatal(&e) { "ERROR" } else { "WARN" },
                "audio",
                &format!("microphone error ({:?})", e.kind()),
            );
            if is_fatal(&e) {
                let _ = lost.send(());
            }
        },
        None,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_names_are_trimmed_and_empty_names_are_absent() {
        assert_eq!(
            non_empty(Some(" MacBook Pro Microphone ".into())).as_deref(),
            Some("MacBook Pro Microphone")
        );
        assert_eq!(non_empty(Some("   ".into())), None);
        assert_eq!(non_empty(Some(String::new())), None);
        assert_eq!(non_empty(None), None);
    }

    #[test]
    fn uitest_override_sets_or_clears_the_device_name() {
        let key = "SCRIBULAR_UITEST_MICROPHONE_NAME";
        let previous = std::env::var(key).ok();
        std::env::set_var(key, "Test USB Mic");
        assert_eq!(default_input_device_name().as_deref(), Some("Test USB Mic"));
        std::env::set_var(key, "");
        assert_eq!(default_input_device_name(), None);
        std::env::set_var(key, "  ");
        assert_eq!(default_input_device_name(), None);
        match previous {
            Some(v) => std::env::set_var(key, v),
            None => std::env::remove_var(key),
        }
    }
}
