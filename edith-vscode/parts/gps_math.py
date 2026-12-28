"""GPS maths: distance and bearing between points, flat metres around a start point, and which way to turn.

Use: m = distance(lat1, lon1, lat2, lon2); deg = bearing(lat1, lon1, lat2, lon2)   (0 = north, 90 = east)
Use: east, north = to_metres(lat, lon, lat0, lon0); lat, lon = to_gps(east, north, lat0, lon0); deg = turn(heading, wanted)   (+ = right)
Words: gps, gnss, rtk, waypoint, latitude, longitude, bearing, heading, navigation, autonomous, distance to
"""
import math

EARTH = 6371008.8  # mean radius in metres; distances are within about 0.5 %


def distance(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    h = math.sin((b - a) / 2) ** 2 + math.cos(a) * math.cos(b) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * EARTH * math.asin(min(1.0, math.sqrt(h)))


def bearing(lat1, lon1, lat2, lon2):
    a, b, d = math.radians(lat1), math.radians(lat2), math.radians(lon2 - lon1)
    return math.degrees(math.atan2(math.sin(d) * math.cos(b), math.cos(a) * math.sin(b) - math.sin(a) * math.cos(b) * math.cos(d))) % 360


def to_metres(lat, lon, lat0, lon0):
    """East and north of the start point. Good for a few kilometres."""
    return math.radians(lon - lon0) * EARTH * math.cos(math.radians(lat0)), math.radians(lat - lat0) * EARTH


def to_gps(east, north, lat0, lon0):
    return lat0 + math.degrees(north / EARTH), lon0 + math.degrees(east / (EARTH * math.cos(math.radians(lat0))))


def turn(heading, wanted):
    """The shortest turn in degrees, -180 to 180. Positive is to the right."""
    return (wanted - heading + 180) % 360 - 180
