import AVFoundation
import CoreMedia
import Foundation
import ScreenCaptureKit

// Minimal macOS ScreenCaptureKit system-audio recorder for Vaani Notetaker.
// Usage: vaani-sck --out /tmp/system.wav
// Captures system audio ("Others") until SIGTERM/SIGINT, then writes a 16 kHz mono Int16 WAV.

final class SystemAudioRecorder: NSObject, SCStreamOutput {
    private var samples: [Int16] = []
    private let lock = NSLock()
    private var stream: SCStream?

    func start() async throws {
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
        guard let display = content.displays.first else {
            throw NSError(domain: "vaani-sck", code: 1, userInfo: [NSLocalizedDescriptionKey: "No display found"])
        }

        let filter = SCContentFilter(display: display, excludingWindows: [])
        let config = SCStreamConfiguration()
        config.capturesAudio = true
        config.excludesCurrentProcessAudio = true
        config.sampleRate = 16000
        config.channelCount = 1
        // Minimal dummy video config (required on macOS 13–14)
        config.width = 2
        config.height = 2
        config.minimumFrameInterval = CMTime(value: 1, timescale: 1)

        let s = SCStream(filter: filter, configuration: config, delegate: nil)
        try s.addStreamOutput(self, type: .audio, sampleHandlerQueue: DispatchQueue(label: "vaani.sck.audio"))
        try await s.startCapture()
        self.stream = s
    }

    func stop() async {
        try? await stream?.stopCapture()
        stream = nil
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .audio, sampleBuffer.isValid else { return }
        guard let blockBuffer = CMSampleBufferGetDataBuffer(sampleBuffer) else { return }

        var length = 0
        var dataPointer: UnsafeMutablePointer<Int8>?
        let status = CMBlockBufferGetDataPointer(
            blockBuffer,
            atOffset: 0,
            lengthAtOffsetOut: nil,
            totalLengthOut: &length,
            dataPointerOut: &dataPointer
        )
        guard status == kCMBlockBufferNoErr, let ptr = dataPointer, length >= 4 else { return }

        let floatCount = length / MemoryLayout<Float>.size
        let floatPtr = ptr.withMemoryRebound(to: Float.self, capacity: floatCount) { $0 }

        lock.lock()
        for i in 0..<floatCount {
            let clamped = max(-1.0, min(1.0, floatPtr[i]))
            samples.append(Int16(clamped * 32767.0))
        }
        lock.unlock()
    }

    func writeWav(to url: URL) throws {
        lock.lock()
        let pcm = samples
        lock.unlock()

        let dataSize = UInt32(pcm.count * 2)
        var header = Data()
        header.append(contentsOf: Array("RIFF".utf8))
        header.append(littleEndian: UInt32(36 + dataSize))
        header.append(contentsOf: Array("WAVEfmt ".utf8))
        header.append(littleEndian: UInt32(16))
        header.append(littleEndian: UInt16(1))       // PCM
        header.append(littleEndian: UInt16(1))       // mono
        header.append(littleEndian: UInt32(16000))   // sample rate
        header.append(littleEndian: UInt32(32000))   // byte rate
        header.append(littleEndian: UInt16(2))       // block align
        header.append(littleEndian: UInt16(16))      // bits per sample
        header.append(contentsOf: Array("data".utf8))
        header.append(littleEndian: dataSize)

        var fileData = header
        pcm.withUnsafeBytes { raw in
            fileData.append(raw.bindMemory(to: UInt8.self))
        }
        try fileData.write(to: url)
    }
}

extension Data {
    mutating func append<T: FixedWidthInteger>(littleEndian value: T) {
        var le = value.littleEndian
        Swift.withUnsafeBytes(of: &le) { append(contentsOf: $0) }
    }
}

var outPath = ""
let args = CommandLine.arguments
var idx = 1
while idx < args.count {
    if args[idx] == "--out", idx + 1 < args.count {
        outPath = args[idx + 1]
        idx += 2
    } else {
        idx += 1
    }
}

if outPath.isEmpty {
    print("{\"error\":\"Usage: vaani-sck --out <path.wav>\"}")
    exit(1)
}

let recorder = SystemAudioRecorder()
var stopRequested = false

signal(SIGTERM) { _ in stopRequested = true }
signal(SIGINT) { _ in stopRequested = true }

Task {
    do {
        try await recorder.start()
        print("{\"type\":\"ready\"}")
        fflush(stdout)
        while !stopRequested {
            try? await Task.sleep(nanoseconds: 100_000_000)
        }
        await recorder.stop()
        try recorder.writeWav(to: URL(fileURLWithPath: outPath))
        print("{\"type\":\"done\",\"out\":\"\(outPath)\"}")
        fflush(stdout)
        exit(0)
    } catch {
        print("{\"error\":\"\(error.localizedDescription.replacingOccurrences(of: "\"", with: "\\\""))\"}")
        fflush(stdout)
        exit(1)
    }
}

dispatchMain()
