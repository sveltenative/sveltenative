import MapKit
import SvelteNative
import SwiftUI

nonisolated public enum SvelteMaps: Sendable {
    public static var components: Array<NativeComponent> {
        [
            NativeComponent("mapview", of: MapAttributes.self, events: [Event("regionchange", of: MapRegion.self)]) {
                MapElement(element: $0, attributes: $1)
            },
            NativeComponent("mapmarker", of: MarkerAttributes.self) { element, _ in MisplacedMarker(element: element) },
        ]
    }
}

nonisolated enum MapStyleName: String, Decodable {
    case standard, imagery, hybrid
}

nonisolated struct MapAttributes: Decodable {
    var latitude: Double?
    var longitude: Double?
    var span: Double?
    var mapstyle: MapStyleName?
}

nonisolated struct MarkerAttributes: Decodable {
    let latitude: Double
    let longitude: Double
    var title: String?
    var symbol: String?
    var tint: JSONValue?
}

nonisolated struct MapRegion: Codable, Equatable {
    let latitude: Double
    let longitude: Double
    let latitudeDelta: Double
    let longitudeDelta: Double

    init(_ region: MKCoordinateRegion) {
        latitude = region.center.latitude
        longitude = region.center.longitude
        latitudeDelta = region.span.latitudeDelta
        longitudeDelta = region.span.longitudeDelta
    }

    init(latitude: Double, longitude: Double, span: Double) {
        self.latitude = latitude
        self.longitude = longitude
        latitudeDelta = span
        longitudeDelta = span
    }

    var region: MKCoordinateRegion {
        MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
            span: MKCoordinateSpan(latitudeDelta: latitudeDelta, longitudeDelta: longitudeDelta))
    }

    static func moves(from old: Self?, to new: Self, showing shown: Self?) -> Bool {
        guard let shown else { return true }
        let showsCenter = abs(shown.latitude - new.latitude) < 1e-9 && abs(shown.longitude - new.longitude) < 1e-9
        let showsSpan = old?.latitudeDelta == new.latitudeDelta || abs(shown.latitudeDelta - new.latitudeDelta) < 1e-9
        return !(showsCenter && showsSpan)
    }
}

struct MapMarker: Identifiable {
    let id: Int
    let title: String
    let coordinate: CLLocationCoordinate2D
    let symbol: String?
    let tint: AnyShapeStyle?

    static func read(_ elements: Array<NativeElement>) -> (markers: Array<Self>, problems: Array<() -> Void>) {
        var markers: Array<Self> = []
        var problems: Array<() -> Void> = []
        for element in elements {
            guard element.name == "mapmarker" else {
                problems.append { element.warn("<mapview> shows only <mapmarker> elements, so it skips <\(element.tag)>.") }
                continue
            }
            do {
                let attributes = try element.decode(MarkerAttributes.self)
                markers.append(
                    Self(
                        id: element.id, title: attributes.title ?? "",
                        coordinate: CLLocationCoordinate2D(latitude: attributes.latitude, longitude: attributes.longitude),
                        symbol: attributes.symbol, tint: attributes.tint.flatMap(NativeElement.style)))
            } catch {
                problems.append { element.report(error) }
            }
        }
        return (markers, problems)
    }
}

struct MapElement: View {
    let element: NativeElement
    let attributes: MapAttributes
    @State private var position = MapCameraPosition.automatic
    @State private var shown: MapRegion?

    private var target: MapRegion? {
        guard let latitude = attributes.latitude, let longitude = attributes.longitude else { return nil }
        return MapRegion(latitude: latitude, longitude: longitude, span: attributes.span ?? 0.1)
    }

    var body: some View {
        let reading = MapMarker.read(element.elements)
        Map(position: $position) {
            ForEach(reading.markers) { marker in
                Marker(marker.title, systemImage: marker.symbol ?? "mappin", coordinate: marker.coordinate)
                    .tint(marker.tint ?? AnyShapeStyle(.red))
            }
        }
        .mapStyle(Self.style(attributes.mapstyle))
        .onAppear { if let target { position = .region(target.region) } }
        .onChange(of: target) { old, target in
            guard let target, MapRegion.moves(from: old, to: target, showing: shown) else { return }
            withAnimation { position = .region(target.region) }
        }
        .onMapCameraChange(frequency: .onEnd) { context in
            let region = MapRegion(context.region)
            shown = region
            element.send("regionchange", region)
        }
        .onChange(of: reading.markers.map(\.id), initial: true) { for problem in reading.problems { problem() } }
    }

    private static func style(_ name: MapStyleName?) -> MapStyle {
        switch name {
        case .imagery: .imagery
        case .hybrid: .hybrid
        case .standard, nil: .standard
        }
    }
}

private struct MisplacedMarker: View {
    let element: NativeElement

    var body: some View {
        Color.clear.frame(width: 0, height: 0).onAppear {
            element.warn("<mapmarker> only shows inside a <mapview>, so it shows nothing here.")
        }
    }
}
