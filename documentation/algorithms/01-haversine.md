# Algorithm 1 — Haversine Great-Circle Distance & Bounding-Box Prefilter

**Implementation:** `src/lib/algorithms/haversine.ts`  
**Unit tests:** `tests/unit/haversine.test.ts`

## Purpose

Compute the shortest distance over the Earth's surface between two `(latitude, longitude)` pairs in kilometres, and generate a coarse latitude/longitude rectangle (`boundingBox`) so PostgreSQL can narrow candidate rows via a B-tree index range scan before exact Haversine evaluation.

## Mathematical Formulation

Given points $(\phi_1, \lambda_1)$ and $(\phi_2, \lambda_2)$ in radians and Earth's mean radius $R = 6371.0088\text{ km}$ (`EARTH_RADIUS_KM`):

$$\Delta\phi = \phi_2 - \phi_1, \qquad \Delta\lambda = \lambda_2 - \lambda_1$$

$$h = \sin^2\!\left(\frac{\Delta\phi}{2}\right) + \cos\phi_1 \cdot \cos\phi_2 \cdot \sin^2\!\left(\frac{\Delta\lambda}{2}\right)$$

$$c = 2 \cdot \operatorname{atan2}\!\left(\sqrt{h},\, \sqrt{1 - h}\right), \qquad d = R \cdot c$$

Using `atan2` instead of `asin(sqrt(h))` preserves numerical stability for short city-scale distances (2–50 km).

### Coordinate Validation (`isValidCoordinates`)

- Rejects `null`, `undefined`, non-finite numbers (`NaN`, `Infinity`), out-of-range coordinates (`|lat| > 90` or `|lon| > 180`), and `(0, 0)` ("null island").
- `distanceKmOrNull` returns `null` on invalid/missing coordinates so the UI displays `"Distance unavailable"` rather than fabricating a distance.

### Bounding-Box Prefilter (`boundingBox`)

$$\Delta\text{lat} = \frac{\text{radiusKm}}{111.045}, \qquad \Delta\text{lon} = \frac{\text{radiusKm}}{111.045 \cdot |\cos(\text{lat}_0)|}$$

- Clamped to `[-90, 90]` latitude and wrapped across `±180°` longitude (`crossesAntimeridian` flag when split predicate is required).
- Near the poles (`|cos(lat)| < 1e-6`), `deltaLon` degrades safely to `180°`.

## Flowchart

```mermaid
flowchart TD
    A["Input: origin (lat1, lon1), target (lat2, lon2)"] --> B{"isValidCoordinates(origin) AND isValidCoordinates(target)?"}
    B -- "No" --> C["Return null (or throw RangeError in strict haversineDistanceKm)"]
    B -- "Yes" --> D["Convert lat1, lat2, dLat, dLon to radians"]
    D --> E["Compute h = sin²(dLat/2) + cos(lat1)*cos(lat2)*sin²(dLon/2)"]
    E --> F["Compute c = 2 * atan2(sqrt(h), sqrt(1 - h))"]
    F --> G["Return d = 6371.0088 * c (km)"]
```

## Worked Numerical Example (New Delhi: Connaught Place to AIIMS)

- **Origin $A$:** $(28.6315^\circ,\, 77.2167^\circ)$
- **Destination $B$:** $(28.5672^\circ,\, 77.2100^\circ)$
- $\Delta\phi = -0.0643^\circ = -0.00112225\text{ rad}$
- $\Delta\lambda = -0.0067^\circ = -0.00011694\text{ rad}$
- $\sin^2(\Delta\phi/2) \approx 3.1486 \times 10^{-7}$
- $\cos\phi_1 \cos\phi_2 \sin^2(\Delta\lambda/2) \approx 0.7706 \times 3.4186 \times 10^{-9} \approx 2.634 \times 10^{-9}$
- $h \approx 3.1750 \times 10^{-7}$, $\sqrt{h} \approx 5.6347 \times 10^{-4}$
- $c \approx 2 \times 5.6347 \times 10^{-4} = 1.1269 \times 10^{-3}\text{ rad}$
- $d = 6371.0088 \times 1.1269 \times 10^{-3} \approx \mathbf{7.18\text{ km}}$

## Complexity

- **Time:** $O(1)$ per coordinate pair.
- **Space:** $O(1)$.
