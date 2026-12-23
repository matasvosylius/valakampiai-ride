"""Shared local frame: metres east/north of a fixed origin in the middle of the loop."""
import math
LAT0, LON0 = 54.7365, 25.3056
KX = 111320 * math.cos(math.radians(LAT0))
KY = 111132.0

def to_xy(lat, lon):
    return (lon - LON0) * KX, (lat - LAT0) * KY

def to_ll(x, y):
    return LAT0 + y / KY, LON0 + x / KX
