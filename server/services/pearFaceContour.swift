import Foundation
import Vision

let request = VNDetectFaceLandmarksRequest()
request.usesCPUOnly = true
let handler = VNImageRequestHandler(url: URL(fileURLWithPath: CommandLine.arguments[1]))
do {
    try handler.perform([request])
    guard let faces = request.results, faces.count == 1,
          let face = faces.first, let contour = face.landmarks?.faceContour else { exit(2) }
    let bounds = face.boundingBox
    let points = contour.normalizedPoints.map {
        [(bounds.minX + $0.x * bounds.width) * 1024,
         (1 - (bounds.minY + $0.y * bounds.height)) * 1536]
    }
    let data = try JSONEncoder().encode(points)
    print(String(decoding: data, as: UTF8.self))
} catch {
    exit(3)
}
