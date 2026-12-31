import Foundation
import Vision

struct Rect: Encodable {
    let x, y, width, height: CGFloat
}

struct Observation: Encodable {
    let provider = "apple-vision"
    let label: String
    let confidence: Float
    let rect: Rect
}

func recognize(_ path: String, languages: [String]) throws -> [Observation] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.minimumTextHeight = 0.003
    request.recognitionLanguages = languages
    let handler = VNImageRequestHandler(url: URL(fileURLWithPath: path), options: [:])
    try handler.perform([request])
    return (request.results ?? []).compactMap { observation in
        guard let best = observation.topCandidates(1).first else { return nil }
        let label = best.string.trimmingCharacters(in: .whitespacesAndNewlines)
        let box = observation.boundingBox.intersection(CGRect(x: 0, y: 0, width: 1, height: 1))
        guard !label.isEmpty, !box.isEmpty else { return nil }
        // Vision uses a bottom-left origin, UI graph observations use top-left.
        return Observation(label: label, confidence: best.confidence,
                           rect: Rect(x: box.minX, y: 1 - box.maxY, width: box.width, height: box.height))
    }
}

do {
    guard CommandLine.arguments.count >= 2 else {
        FileHandle.standardError.write(Data("Usage: swift vision-ocr.swift <image> [languages...]".utf8))
        exit(2)
    }
    let languages = Array(CommandLine.arguments.dropFirst(2))
    let observations = try recognize(CommandLine.arguments[1], languages: languages.isEmpty ? ["zh-Hans", "en-US"] : languages)
    FileHandle.standardOutput.write(try JSONEncoder().encode(observations))
} catch {
    FileHandle.standardError.write(Data(error.localizedDescription.utf8))
    exit(1)
}
