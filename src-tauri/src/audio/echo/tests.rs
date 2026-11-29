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

fn gain_db(render: &[f32], capture: &[f32], settle_frames: usize) -> f64 {
    let mut echo = Echo::new().unwrap();
    let mut render_tx = Render::new(echo.render_queue().unwrap());
    let (mut before, mut after) = (0.0, 0.0);
    for (i, (r, c)) in render
        .chunks_exact(FRAME)
        .zip(capture.chunks_exact(FRAME))
        .enumerate()
    {
        let mut out = <[f32; FRAME]>::try_from(c).unwrap();
        render_tx.push(i * FRAME, r);
        echo.frame(i * FRAME, &mut out);
        if i >= settle_frames {
            before += c.iter().map(|v| f64::from(*v).powi(2)).sum::<f64>();
            after += out.iter().map(|v| f64::from(*v).powi(2)).sum::<f64>();
        }
    }
    assert_eq!(echo.processed, capture.len() / FRAME);
    10.0 * (after / before).log10()
}

#[test]
fn as1_removes_delayed_far_end_echo() {
    let render = speech();
    let (mut lowpass, mut seed) = (0.0, 73);
    let capture: Vec<_> = (0..render.len())
        .map(|i| {
            let delayed = i.checked_sub(8 * FRAME).map_or(0.0, |j| render[j]);
            lowpass += 0.45 * (delayed - lowpass);
            0.4 * lowpass + 0.00005 * noise(&mut seed)
        })
        .collect();
    let gain = gain_db(&render, &capture, 300);
    assert!(gain <= -20.0, "echo gain: {gain:.2} dB");
}

#[test]
fn as2_preserves_near_end_with_silent_render() {
    let capture = speech();
    let gain = gain_db(&vec![0.0; capture.len()], &capture, 100);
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
    assert_eq!(echo.fed, 1);
    push(&mut echo, 161, false);
    assert_eq!(echo.fed, 2); // Position 331 is still in the future at capture 320.
    push(&mut echo, 0, true);
    assert_eq!(output, [(0, 171, true), (171, 149, true), (320, 161, true)]);
    assert_eq!(echo.processed, 3);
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
fn as4_in_room_and_failed_aec_save_raw_mic() {
    use crate::diag::log::{init, reset_for_tests, TEST_LOG_LOCK};
    let _guard = TEST_LOG_LOCK.lock().unwrap();
    let dir = std::env::temp_dir().join(format!("scribular-aec-test-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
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
