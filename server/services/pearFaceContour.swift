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
    func points(_ region: VNFaceLandmarkRegion2D) -> [[Double]] {
        region.normalizedPoints.map {
            let x = Double(bounds.minX) + Double($0.x) * Double(bounds.width)
            let y = Double(bounds.minY) + Double($0.y) * Double(bounds.height)
            return [x * 1024, (1 - y) * 1536]
        }
    }
    func center(_ region: VNFaceLandmarkRegion2D?) -> [Double]? {
        guard let region = region, region.pointCount > 0 else { return nil }
        let values = points(region)
        return (0...1).map { axis in
            values.reduce(0) { $0 + $1[axis] } / Double(values.count)
        }
    }
    var measurement = ["contour": points(contour)]
    if let left = center(face.landmarks?.leftEye), let right = center(face.landmarks?.rightEye),
       let mouth = center(face.landmarks?.outerLips) {
        measurement["samples"] = [left, right, mouth]
    }
    let data = try JSONEncoder().encode(measurement)
    print(String(decoding: data, as: UTF8.self))
} catch {
    exit(3)
}
