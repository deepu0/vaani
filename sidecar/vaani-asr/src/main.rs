use std::env;
use std::fs;
use std::io::{self, Read, Write};
use std::path::Path;
use std::process::{Command, exit};
use tinyasr::{DEFAULT_BEAM, Event, Files, Models, Session, Transcription, Word};

struct PackChoice {
    lang: String,
    model_path: String,
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut model_path = String::new();
    let mut vad_path = String::new();
    let mut lid_path = String::new();
    let mut audio_path = String::new();
    let mut lang = String::new();
    let mut stream_mode = false;
    let mut choices: Vec<PackChoice> = Vec::new();

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--model" if i + 1 < args.len() => {
                model_path = args[i + 1].clone();
                i += 2;
            }
            "--vad" if i + 1 < args.len() => {
                vad_path = args[i + 1].clone();
                i += 2;
            }
            "--lid" if i + 1 < args.len() => {
                lid_path = args[i + 1].clone();
                i += 2;
            }
            "--audio" if i + 1 < args.len() => {
                audio_path = args[i + 1].clone();
                i += 2;
            }
            "--lang" if i + 1 < args.len() => {
                lang = args[i + 1].clone();
                i += 2;
            }
            "--stream" => {
                stream_mode = true;
                i += 1;
            }
            "--pack" if i + 1 < args.len() => {
                if let Some((l, p)) = args[i + 1].split_once('=') {
                    choices.push(PackChoice {
                        lang: l.to_string(),
                        model_path: p.to_string(),
                    });
                }
                i += 2;
            }
            _ => i += 1,
        }
    }

    if vad_path.is_empty() || (model_path.is_empty() && choices.is_empty()) {
        fail("Usage: vaani-asr --vad <silero_vad> --model <tzf.gz> [--lang <code>] [--stream | --audio <wav>]");
    }

    let vad_bytes = match read_maybe_gz(&vad_path) {
        Ok(b) => b,
        Err(e) => fail(&format!("Failed to read VAD: {e}")),
    };

    if stream_mode {
        let target_model = if !model_path.is_empty() {
            model_path
        } else {
            choices[0].model_path.clone()
        };
        let target_lang = if !lang.is_empty() {
            lang
        } else if !choices.is_empty() {
            choices[0].lang.clone()
        } else {
            String::new()
        };
        run_stream_mode(&target_model, &vad_bytes, &target_lang);
        return;
    }

    if audio_path.is_empty() {
        fail("Missing --audio <wav> (or pass --stream for live stdin PCM16)");
    }

    let samples = match read_wav_f32(&audio_path) {
        Ok(s) => s,
        Err(e) => fail(&format!("Failed to read WAV: {e}")),
    };

    // Multi-pack auto-detect mode using tinylid
    let mut detected_prob: Option<f32> = None;
    let (chosen_model_path, chosen_lang) = if !choices.is_empty() && !lid_path.is_empty() {
        let lid_bytes = match read_maybe_gz(&lid_path) {
            Ok(b) => b,
            Err(e) => fail(&format!("Failed to read tinylid: {e}")),
        };
        let mut lid = match tinyasr::lid::Model::from_bytes(&lid_bytes) {
            Ok(m) => m,
            Err(e) => fail(&format!("Failed to load tinylid: {e}")),
        };
        let _ = lid.set_vad(&vad_bytes);
        let lang_refs: Vec<&str> = choices.iter().map(|c| c.lang.as_str()).collect();
        let picked = lid.detect(&samples, &lang_refs);
        if let Some((best_lang, p)) = picked {
            detected_prob = Some(p);
            if let Some(found) = choices.iter().find(|c| c.lang.eq_ignore_ascii_case(&best_lang)) {
                (found.model_path.clone(), found.lang.clone())
            } else {
                (choices[0].model_path.clone(), choices[0].lang.clone())
            }
        } else {
            (choices[0].model_path.clone(), choices[0].lang.clone())
        }
    } else if !choices.is_empty() {
        (choices[0].model_path.clone(), choices[0].lang.clone())
    } else {
        (model_path, lang)
    };

    let asr_bytes = match read_maybe_gz(&chosen_model_path) {
        Ok(b) => b,
        Err(e) => fail(&format!("Failed to read model: {e}")),
    };

    let mut models = match Models::load(Files {
        asr: &asr_bytes,
        vad: &vad_bytes,
    }) {
        Ok(m) => m,
        Err(e) => fail(&format!("Failed to load TinyASR models: {e}")),
    };

    let threads = std::thread::available_parallelism()
        .map(|n| n.get().min(4))
        .unwrap_or(1);
    models.set_threads(threads);

    let final_lang = if !chosen_lang.is_empty() {
        chosen_lang
    } else {
        models.langs().first().copied().unwrap_or("en").to_string()
    };

    let mut tr = match Transcription::new(&models, &final_lang, DEFAULT_BEAM) {
        Ok(t) => t,
        Err(e) => fail(&e),
    };

    tr.push(&samples);
    tr.finish();

    let mut out_text = String::new();
    for piece in tr {
        append_words(&mut out_text, &piece);
    }

    let escaped = json_escape(&out_text);
    let escaped_lang = json_escape(&final_lang);
    if let Some(p) = detected_prob {
        println!(r#"{{"text":"{escaped}","lang":"{escaped_lang}","confidence":{p:.3}}}"#);
    } else {
        println!(r#"{{"text":"{escaped}","lang":"{escaped_lang}"}}"#);
    }
}

fn run_stream_mode(model_path: &str, vad_bytes: &[u8], lang: &str) {
    let asr_bytes = match read_maybe_gz(model_path) {
        Ok(b) => b,
        Err(e) => fail(&format!("Failed to read model: {e}")),
    };

    let mut models = match Models::load(Files {
        asr: &asr_bytes,
        vad: vad_bytes,
    }) {
        Ok(m) => m,
        Err(e) => fail(&format!("Failed to load TinyASR models: {e}")),
    };

    let threads = std::thread::available_parallelism()
        .map(|n| n.get().min(4))
        .unwrap_or(1);
    models.set_threads(threads);

    let final_lang = if !lang.is_empty() {
        lang.to_string()
    } else {
        models.langs().first().copied().unwrap_or("en").to_string()
    };

    let mut session = match Session::new(&models, &final_lang, Default::default()) {
        Ok(s) => s,
        Err(e) => fail(&e),
    };

    let stdout = io::stdout();
    let mut out = stdout.lock();
    let _ = writeln!(out, r#"{{"type":"ready","lang":"{}"}}"#, json_escape(&final_lang));
    let _ = out.flush();

    let stdin = io::stdin();
    let mut reader = stdin.lock();
    // 320 ms at 16 kHz Int16 mono = 5120 samples = 10240 bytes
    let mut buf = vec![0u8; 10240];
    let mut leftover: Vec<u8> = Vec::new();
    let mut last_partial = String::new();

    loop {
        let n = match reader.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => n,
            Err(_) => break,
        };
        leftover.extend_from_slice(&buf[..n]);
        let usable = leftover.len() & !1;
        if usable == 0 {
            continue;
        }
        let mut samples = Vec::with_capacity(usable / 2);
        for chunk in leftover[..usable].chunks_exact(2) {
            let v = i16::from_le_bytes([chunk[0], chunk[1]]);
            samples.push(v as f32 / 32768.0);
        }
        leftover.drain(..usable);

        let events = session.push(&samples);
        emit_events(&mut out, events, &mut last_partial);
    }

    let final_events = session.finish();
    emit_events(&mut out, final_events, &mut last_partial);
    let _ = writeln!(out, r#"{{"type":"done"}}"#);
    let _ = out.flush();
}

fn emit_events(out: &mut impl Write, events: Vec<Event>, last_partial: &mut String) {
    for ev in events {
        match ev {
            Event::Commit(words) => {
                let mut text = String::new();
                append_words(&mut text, &words);
                if !text.is_empty() {
                    let _ = writeln!(
                        out,
                        r#"{{"type":"commit","text":"{}"}}"#,
                        json_escape(&text)
                    );
                    let _ = out.flush();
                }
                last_partial.clear();
            }
            Event::Partial { open, tail } => {
                let mut text = String::new();
                append_words(&mut text, &open);
                append_words(&mut text, &tail);
                if text != *last_partial {
                    *last_partial = text.clone();
                    let _ = writeln!(
                        out,
                        r#"{{"type":"partial","text":"{}"}}"#,
                        json_escape(&text)
                    );
                    let _ = out.flush();
                }
            }
            _ => {}
        }
    }
}

fn append_words(out: &mut String, words: &[Word]) {
    for w in words {
        if !out.is_empty() && !w.join {
            out.push(' ');
        }
        out.push_str(&w.text);
    }
}

fn read_maybe_gz(path: &str) -> Result<Vec<u8>, String> {
    if path.ends_with(".gz") {
        let out = Command::new("gunzip")
            .args(["-c", path])
            .output()
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        Ok(out.stdout)
    } else {
        fs::read(Path::new(path)).map_err(|e| e.to_string())
    }
}

fn read_wav_f32(path: &str) -> Result<Vec<f32>, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    if bytes.len() < 44 {
        return Err("WAV file too short".to_string());
    }
    let pcm = &bytes[44..];
    let mut samples = Vec::with_capacity(pcm.len() / 2);
    for chunk in pcm.chunks_exact(2) {
        let v = i16::from_le_bytes([chunk[0], chunk[1]]);
        samples.push(v as f32 / 32768.0);
    }
    Ok(samples)
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c => out.push(c),
        }
    }
    out
}

fn fail(msg: &str) -> ! {
    println!(r#"{{"error":"{}"}}"#, json_escape(msg));
    exit(1);
}
