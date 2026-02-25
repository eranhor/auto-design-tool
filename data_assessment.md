# Available Data Points Assessment

This document lists potential data points available for the Irrigation Design Tool, categorized by source and reliability.

## 1. Property & Lot Boundaries (Authoritative)
**Source**: NSW Spatial Services (NSW Land Parcel & Property Theme)
- **Lot Boundaries**: Official legal boundaries of the land parcel.
- **Property Boundaries**: Grouping of lots into a single property unit.
- **Easements**: (Potential) Underground or shared access areas.

## 2. Structures & Hardscape (Mixed Sources)
**Source**: OpenStreetMap (OSM) via Overpass API
- **Buildings**: Houses, garages, sheds (Tagged as `building=*`).
- **Swimming Pools**: Backyard or community pools (`leisure=swimming_pool`).
- **Fences/Walls**: Property and internal boundaries (`barrier=fence` or `barrier=wall`).
- **Driveways/Paths**: Paved areas within the lot (`service=driveway` or `surface=asphalt/paved`).

## 3. Vegetation & Green Areas (Mixed Sources)
**Source**: OSM & NSW foundation layers
- **Lawns**: Managed grass areas (`landuse=grass`).
- **Gardens**: Ornamental or food gardens (`leisure=garden`).
- **Trees**: Individual trees (`natural=tree`) or tree rows (`natural=tree_row`).
- **Hedges**: Clipped shrubs (`barrier=hedge`).
- **Urban Vegetation Cover**: (NSW Service) Percent of vegetation cover per mesh block (low resolution for individual plots).

## 4. Land Use & Surface
**Source**: OSM
- **Paving**: Stone, brick, or concrete surfaces (`surface=paving_stones`).
- **Bare Ground**: Unmanaged soil or dirt (`surface=ground`).

---

### Assessment Recommendation

| Data Point | Reliability | Utility for Irrigation | Recommendation |
| :--- | :--- | :--- | :--- |
| **Buildings** | High | Essential (Avoid zones) | Already Implemented |
| **Lot Boundaries** | High | Essential | Already Implemented |
| **Swimming Pools** | Medium | Critical (Avoid zones) | **Add to Tool** |
| **Lawns/Grass** | Medium | Critical (Targets) | **Add to Tool (OSM)** |
| **Gardens** | Medium | Critical (Targets) | **Add to Tool (OSM)** |
| **Fences** | Low-Medium | Important (Barriers) | **Include as optional layer** |
| **Trees** | Medium | Important (Sprinkler placement) | **Add to Tool (OSM)** |

**Note**: OSM data is crowdsourced. In urban areas like Frenchs Forest, it is often very detailed, but coverage may vary.
