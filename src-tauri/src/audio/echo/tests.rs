use super::*;
use crate::audio::{chunk_writer, resample::to_i16, Format};
use crate::store::{key::MemoryKeyStore, AudioSource, InputMode, NewSession, Store};
use std::{fs, sync::mpsc};

fn noise(seed: &mut u32) -> f32 {
    *seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
    ((*seed >> 8) as f32 / (1 << 23) as f32) - 1.0
}

fn speech() -> Vec<f32> {
    let mut seed = 42;
    (0..8 * SAMPLE_RATE as usize)
        .map(|i| {
            let syllable = (i % 3_200) as f32 / 3_200.0;
            0.65 * noise(&mut seed) * (std::f32::consts::PI * syllable).sin().powi(2)
        })
        .collect()
}

fn gain_db(render: &[f32], capture: &[f32], settle_frames: usize, lag_samples: usize) -> f64 {
    let mut echo = Echo::new().unwrap();
    let mut render_tx = Render::new(echo.render_queue().unwrap());
    let mut blocks = CaptureBlocks::default();
    let mut out = Vec::new();
    let mut published = 0;
    for (i, c) in capture.chunks_exact(FRAME).enumerate() {
        let mic_end = (i + 1) * FRAME;
        if lag_samples == 0 {
            render_tx.push(i * FRAME, &render[i * FRAME..mic_end]);
            published = mic_end;
        }
        push_block(&mut blocks, &mut echo, &mut out, c, false);
        // Publish after this mic drain and before the next 10 ms drain.
        if lag_samples > 0 && mic_end >= published + lag_samples {
            render_tx.push(published, &render[published..published + FRAME]);
            published += FRAME;
            push_block(&mut blocks, &mut echo, &mut out, &[], false);
        }
        assert_eq!(out.len(), published);
    }
    while published < render.len() {
        render_tx.push(published, &render[published..published + FRAME]);
        published += FRAME;
        push_block(&mut blocks, &mut echo, &mut out, &[], false);
    }
    push_block(&mut blocks, &mut echo, &mut out, &[], true);
    assert_eq!(
        (echo.processed, echo.fed, echo.late),
        (capture.len() / FRAME, capture.len() / FRAME, 0)
    );
    let energy = |pcm: &[f32]| {
        pcm[settle_frames * FRAME..]
            .iter()
            .map(|v| f64::from(*v).powi(2))
            .sum::<f64>()
    };
    10.0 * (energy(&out) / energy(capture)).log10()
}

fn push_block(
    blocks: &mut CaptureBlocks,
    echo: &mut Echo,
    out: &mut Vec<f32>,
    pcm: &[f32],
    closed: bool,
) {
    let pos = out.len();
    let emit = |pcm, _| {
        out.extend(pcm);
        Ok::<_, ()>(())
    };
    blocks
        .push(echo, pos, &mut pcm.to_vec(), true, closed, emit)
        .unwrap();
}

fn process_frame(echo: &mut Echo, position: usize, pcm: &mut [f32]) {
    let render = echo.take_render(position);
    echo.frame(render, pcm);
}

fn delayed_echo(render: &[f32]) -> Vec<f32> {
    let (mut lowpass, mut seed) = (0.0, 73);
    (0..render.len())
        .map(|i| {
            let delayed = i.checked_sub(8 * FRAME).map_or(0.0, |j| render[j]);
            lowpass += 0.45 * (delayed - lowpass);
            0.4 * lowpass + 0.00005 * noise(&mut seed)
        })
        .collect()
}

#[test]
fn suppresses_echo_in_the_first_second_with_delayed_render() {
    let render = speech();
    let render = &render[..SAMPLE_RATE as usize];
    let capture = delayed_echo(render);
    let gain = gain_db(render, &capture, 0, 6 * FRAME);
    assert!(gain <= -20.0, "first-second echo gain: {gain:.2} dB");
}

#[test]
fn as1_removes_delayed_far_end_echo() {
    let render = speech();
    let capture = delayed_echo(&render);
    for lag_ms in [0, 1, 60] {
        let gain = gain_db(&render, &capture, 300, lag_ms * FRAME / 10);
        assert!(
            gain <= -20.0,
            "echo gain with {lag_ms} ms render lag: {gain:.2} dB"
        );
    }
}

#[test]
fn as2_preserves_near_end_with_silent_render() {
    let capture = speech();
    let gain = gain_db(&vec![0.0; capture.len()], &capture, 100, 0);
    assert!(gain.abs() <= 1.0, "near-end gain: {gain:.2} dB");
}

#[test]
fn as3_preserves_blocks_with_early_late_and_missing_render() {
    let mut echo = Echo::new().unwrap();
    let queue = echo.render_queue().unwrap();
    let mut render = Render::new(queue.clone());
    let mut blocks = CaptureBlocks::default();
    let mut output = Vec::new();
    let mut position = 0;
    let mut push = |echo: &mut Echo, n, closed: bool| {
        blocks
            .push(
                echo,
                position,
                &mut vec![0.125; n],
                !closed,
                closed,
                |pcm, meter| {
                    output.push((position, pcm.len(), meter));
                    position += pcm.len();
                    Ok::<_, ()>(())
                },
            )
            .unwrap();
    };
    push(&mut echo, 171, false); // No render yet; retain the original block.
    render.push(11, &[0.0; 67]);
    render.push(78, &[0.0; 413]); // Frame starts 11, 171, 331.
    push(&mut echo, 149, false);
    push(&mut echo, 161, false);
    assert_eq!(echo.processed, 0); // Slot 0 is still missing and within the lookahead.
    push(&mut echo, 0, true);
    assert_eq!(output, [(0, 171, true), (171, 149, true), (320, 161, true)]);
    assert_eq!(echo.processed, 3);
    assert_eq!(echo.fed, 2); // Position 331 is still in the future at capture 320.
    assert_eq!(echo.raw_samples, 1);

    let mut render = Render::new(queue.clone());
    let (done, completion) = mpsc::channel();
    let writer = std::thread::spawn(move || {
        // No consumer is running; a blocking implementation could not finish this push.
        render.push(1000, &vec![0.0; (RENDER_CAPACITY + 3) * FRAME]);
        let _ = done.send(());
    });
    completion.recv_timeout(Duration::from_secs(2)).unwrap();
    writer.join().unwrap();
    assert_eq!(queue.dropped.load(Relaxed), 3);
    assert_eq!(queue.frames.pop().unwrap().position, 1000 + 3 * FRAME);
    assert_eq!(queue.frames.len(), RENDER_CAPACITY - 1);
}

#[test]
fn render_after_deadline_is_late_and_capture_uses_silence() {
    let mut echo = Echo::new().unwrap();
    let queue = echo.render_queue().unwrap();
    let mut render = Render::new(queue.clone());
    let mut blocks = CaptureBlocks::default();
    let mut out = Vec::new();
    let mic = [0.125; FRAME];
    for _ in 0..10 {
        push_block(&mut blocks, &mut echo, &mut out, &mic, false);
    }
    assert!(out.is_empty());
    push_block(&mut blocks, &mut echo, &mut out, &mic, false);
    assert_eq!(out.len(), FRAME);
    let mut explicit_silence = Echo::new().unwrap();
    let mut expected = mic;
    process_frame(&mut explicit_silence, 0, &mut expected);
    assert_eq!(out, expected);

    render.push(0, &[0.75; FRAME]);
    push_block(&mut blocks, &mut echo, &mut out, &[], false);
    assert_eq!((echo.processed, echo.fed, echo.late), (1, 0, 1));
    queue.invalidate_span();
    push_block(&mut blocks, &mut echo, &mut out, &[], false);
    assert_eq!(out.len(), 11 * FRAME);
}

#[test]
fn ending_render_span_invalidates_queued_and_cached_frames() {
    let mut echo = Echo::new().unwrap();
    let queue = echo.render_queue().unwrap();
    let mut old = Render::new(queue.clone());
    old.push(FRAME, &[0.25; 2 * FRAME]);
    process_frame(&mut echo, 0, &mut [0.0; FRAME]);
    assert!(echo.future.is_some());
    assert_eq!(queue.frames.len(), 1);

    queue.invalidate_span();
    assert!(queue.frames.is_empty());
    let mut new = Render::new(queue.clone());
    new.push(2 * FRAME, &[0.5; FRAME]);
    process_frame(&mut echo, FRAME, &mut [0.0; FRAME]);
    assert_eq!(echo.fed, 0);
    process_frame(&mut echo, 2 * FRAME, &mut [0.0; FRAME]);
    assert_eq!((echo.processed, echo.fed), (3, 1));
}

#[test]
fn render_overflow_and_late_frames_match_explicit_silence() {
    let mut echo = Echo::new().unwrap();
    let queue = echo.render_queue().unwrap();
    let mut render = Render::new(queue.clone());
    let mut reference = Echo::new().unwrap();
    let mut reference_render = Render::new(reference.render_queue().unwrap());
    let speech = speech();
    let start = 10;
    let lost = 3;
    let end = start + lost + RENDER_CAPACITY;
    for i in 0..speech.len() / FRAME {
        if i == start {
            // The slot has already passed when this old frame arrives.
            render.push(0, &[0.75; FRAME]);
        }
        if i == start + lost {
            render.push(start * FRAME, &speech[start * FRAME..end * FRAME]);
            assert_eq!(queue.dropped.load(Relaxed), lost);
        }
        let frame = &speech[i * FRAME..(i + 1) * FRAME];
        let expected = if i < start + lost {
            &[0.0; FRAME]
        } else {
            frame
        };
        if i >= end {
            render.push(i * FRAME, frame);
        }
        reference_render.push(i * FRAME, expected);
        let mut mic = [0.0; FRAME];
        if i >= start + lost + 8 {
            let delayed = &speech[(i - 8) * FRAME..(i - 7) * FRAME];
            for (mic, &render) in mic.iter_mut().zip(delayed) {
                *mic = 0.4 * render;
            }
        }
        let mut explicit = mic;
        process_frame(&mut echo, i * FRAME, &mut mic);
        process_frame(&mut reference, i * FRAME, &mut explicit);
        assert_eq!(mic, explicit, "capture frame {i}");
    }
    assert_eq!(reference.fed - echo.fed, start + lost);
}

#[test]
fn mic_writer_uses_render_on_idle_polls_and_during_shutdown() {
    let echo = Echo::new().unwrap();
    let queue = echo.render_queue().unwrap();
    let mut render = Render::new(queue.clone());
    let store = Arc::new(
        Store::open(
            std::path::Path::new(":memory:"),
            &MemoryKeyStore::with_key([9; 32]),
        )
        .unwrap(),
    );
    let id = store
        .create_session(&NewSession {
            title: "Final drain".into(),
            input_mode: InputMode::MicAndSystem,
            prompt_id: None,
            model_id: None,
        })
        .unwrap()
        .id;
    let (mut mic, consumer) = chunk_writer::channel_with_capacity(FRAME);
    let (live, recv) = mpsc::channel();
    mic.push(&[0.125; FRAME]);
    let writer = chunk_writer::spawn(
        store,
        id,
        AudioSource::Mic,
        chunk_writer::Input {
            format: Format {
                sample_rate: SAMPLE_RATE,
                channels: 1,
            },
            consumer,
            timeline: Default::default(),
            level: Default::default(),
            align: None,
            echo: Some(echo),
            render: None,
        },
        live,
    )
    .unwrap();
    assert_eq!(
        recv.recv_timeout(Duration::from_millis(100)),
        Err(mpsc::RecvTimeoutError::Timeout)
    );
    render.push(0, &[0.25; FRAME]);
    let (start, pcm) = recv.recv_timeout(Duration::from_secs(2)).unwrap();
    assert_eq!((start, pcm.len()), (0, FRAME));

    let gate = queue.final_drain();
    mic.push(&[0.125; FRAME]);
    drop(mic);
    assert_eq!(
        recv.recv_timeout(Duration::from_millis(100)),
        Err(mpsc::RecvTimeoutError::Timeout)
    );
    render.push(FRAME, &[0.25; FRAME]);
    drop(gate);
    let (timeline, echo) = writer.join().unwrap().unwrap();
    assert_eq!(timeline.samples, 2 * FRAME);
    assert_eq!(echo.unwrap().fed, 2);
}

#[test]
fn as4_in_room_and_failed_aec_save_raw_mic() {
    use crate::diag::log::{init, reset_for_tests, TEST_LOG_LOCK};
    let _guard = TEST_LOG_LOCK.lock().unwrap();
    let dir = std::env::temp_dir().join(format!("scribular-aec-test-{}", std::process::id()));
    if let Err(error) = fs::remove_dir_all(&dir) {
        assert_eq!(error.kind(), std::io::ErrorKind::NotFound);
    }
    fs::create_dir(&dir).unwrap();
    init(&dir).unwrap();
    let store =
        Arc::new(Store::open(&dir.join("test.db"), &MemoryKeyStore::with_key([9; 32])).unwrap());
    let original = [0.15, -0.2, 0.35, -0.49].repeat(233);
    let expected: Vec<_> = original.iter().copied().map(to_i16).collect();
    let mut failed = Echo::new().unwrap();
    failed.fail_capture = true;
    for (input_mode, echo) in [
        (InputMode::Mic, Echo::start(false)),
        (InputMode::MicAndSystem, failed),
    ] {
        let id = store
            .create_session(&NewSession {
                title: "Fixture".into(),
                input_mode,
                prompt_id: None,
                model_id: None,
            })
            .unwrap()
            .id;
        let (mut sink, consumer) = chunk_writer::channel_with_capacity(1024);
        let (live, recv) = mpsc::channel();
        let writer = chunk_writer::spawn(
            store.clone(),
            id.clone(),
            AudioSource::Mic,
            chunk_writer::Input {
                format: Format {
                    sample_rate: SAMPLE_RATE,
                    channels: 1,
                },
                consumer,
                timeline: Default::default(),
                level: Default::default(),
                align: None,
                echo: Some(echo),
                render: None,
            },
            live,
        )
        .unwrap();
        let (a, b) = original.split_at(455);
        sink.push(a);
        assert_eq!(
            recv.recv_timeout(Duration::from_secs(2)).unwrap(),
            (0, a.to_vec())
        );
        sink.push(b);
        drop(sink);
        assert_eq!(
            recv.recv_timeout(Duration::from_secs(2)).unwrap(),
            (a.len(), b.to_vec())
        );
        let (timeline, echo) = writer.join().unwrap().unwrap();
        assert_eq!(timeline.samples, original.len());
        assert_eq!(echo.unwrap().raw_samples, original.len());
        assert_eq!(
            store.audio_samples(&id, AudioSource::Mic).unwrap(),
            expected
        );
    }
    let log = fs::read_to_string(dir.join("scribular.log")).unwrap();
    reset_for_tests();
    drop(store);
    fs::remove_dir_all(dir).unwrap();
    assert!(log.contains("echo cancellation: off (in_room)"));
    assert_eq!(
        log.matches("echo cancellation process failed; using raw mic")
            .count(),
        1
    );
}
