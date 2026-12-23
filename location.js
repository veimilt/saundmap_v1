const earthRadiusMeters = 6371000;

export function distanceBetweenMeters(first, second) {
  const radians = Math.PI / 180;
  const latitudeDelta = (second.lat - first.lat) * radians;
  const longitudeDelta = (second.lon - first.lon) * radians;
  const firstLatitude = first.lat * radians;
  const secondLatitude = second.lat * radians;
  const haversine = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) * Math.cos(secondLatitude) *
    Math.sin(longitudeDelta / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function jitterCoordinates(latitude, longitude, radiusMeters = 2000, random = Math.random) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      !Number.isFinite(radiusMeters) || radiusMeters < 0) {
    throw new RangeError("Coordinates must be valid latitude and longitude values.");
  }

  const distance = radiusMeters * Math.sqrt(random());
  const bearing = 2 * Math.PI * random();
  const angularDistance = distance / earthRadiusMeters;
  const latitudeRadians = latitude * Math.PI / 180;
  const longitudeRadians = longitude * Math.PI / 180;
  const newLatitude = Math.asin(
    Math.sin(latitudeRadians) * Math.cos(angularDistance) +
    Math.cos(latitudeRadians) * Math.sin(angularDistance) * Math.cos(bearing)
  );
  const newLongitude = longitudeRadians + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latitudeRadians),
    Math.cos(angularDistance) - Math.sin(latitudeRadians) * Math.sin(newLatitude)
  );

  return {
    lat: newLatitude * 180 / Math.PI,
    lon: ((newLongitude * 180 / Math.PI + 540) % 360) - 180
  };
}

export function placeCityCoordinates(latitude, longitude, existingLocations = [], random = Math.random) {
  const nearbyLocations = existingLocations.filter(function(location) {
    return Number.isFinite(location.lat) && Number.isFinite(location.lon) &&
      distanceBetweenMeters({ lat: latitude, lon: longitude }, location) <= 600;
  });
  let bestCandidate = null;
  let bestSeparation = -1;

  for (let attempt = 0; attempt < 48; attempt += 1) {
    const candidate = jitterCoordinates(latitude, longitude, 500, random);
    const separation = nearbyLocations.reduce(function(minimum, location) {
      return Math.min(minimum, distanceBetweenMeters(candidate, location));
    }, Infinity);
    if (separation >= 100) return candidate;
    if (separation > bestSeparation) {
      bestCandidate = candidate;
      bestSeparation = separation;
    }
  }

  return bestCandidate;
}
