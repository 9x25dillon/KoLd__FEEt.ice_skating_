"""Read the deliberately small, editable SVG vocabulary used by the atelier.

Not a general SVG importer: absolute M/L/C, untransformed groups, and circles.
Reject unsupported art instead of silently producing the wrong costume.
Coordinates are returned in SVG units; Blender handles the garment mapping.
"""

import math
import re
import xml.etree.ElementTree as ET

TOKEN = re.compile(r"[MLC]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?")


def sample_path(data, spacing=7.0):
    tokens = TOKEN.findall(data)
    if TOKEN.sub("", data).strip(" ,\t\r\n"):
        raise ValueError("Atelier paths support only absolute M, L and C commands")
    points, cursor, i = [], None, 0
    while i < len(tokens):
        command = tokens[i]
        count = {"M": 2, "L": 2, "C": 6}.get(command)
        if count is None or i + count >= len(tokens):
            raise ValueError("Each segment needs an explicit M/L/C and coordinates")
        values = [float(value) for value in tokens[i + 1:i + count + 1]]
        i += count + 1
        end = tuple(values[-2:])
        if command == "M":
            if points:
                raise ValueError("Use a separate path for each embroidery stroke")
            points.append(end)
        else:
            if cursor is None:
                raise ValueError("A path must start with M")
            controls = [cursor, tuple(values[:2]), tuple(values[2:4]), end] if command == "C" else [cursor, end]
            length = sum(math.dist(a, b) for a, b in zip(controls, controls[1:]))
            steps = max(1, math.ceil(length / spacing))
            for step in range(1, steps + 1):
                t = step / steps
                if command == "L":
                    point = tuple((1-t)*a + t*b for a, b in zip(cursor, end))
                else:
                    a, b, c, d = controls
                    point = tuple((1-t)**3*a[k] + 3*(1-t)**2*t*b[k] + 3*(1-t)*t*t*c[k] + t**3*d[k] for k in range(2))
                points.append(point)
        cursor = end
    if len(points) < 2:
        raise ValueError("An embroidery stroke needs at least two points")
    return points


def read_motif(path):
    root = ET.parse(path).getroot()
    view = tuple(float(n) for n in root.attrib["viewBox"].split())
    if len(view) != 4 or view[2] <= 0 or view[3] <= 0:
        raise ValueError("SVG needs a nonempty viewBox")
    strokes, stones = [], []

    def visit(element, role=""):
        if "transform" in element.attrib:
            raise ValueError("Bake SVG transforms into coordinates first")
        role = element.get("data-role", role)
        tag = element.tag.rsplit("}", 1)[-1]
        if tag == "path" and role == "thread":
            width = float(element.get("stroke-width", "3"))
            if width <= 0:
                raise ValueError("Thread width must be positive")
            strokes.append((sample_path(element.attrib["d"]), width))
        elif tag == "circle" and role == "stone":
            stone = tuple(float(element.attrib[key]) for key in ("cx", "cy", "r"))
            if stone[2] <= 0:
                raise ValueError("Stone radius must be positive")
            stones.append(stone)
        elif tag not in {"svg", "g", "title", "desc", "metadata"}:
            raise ValueError(f"Unsupported atelier element: {tag}")
        for child in element:
            visit(child, role)

    visit(root)
    if not strokes:
        raise ValueError("SVG has no thread paths")
    return {"view_box": view, "strokes": strokes, "stones": stones}
