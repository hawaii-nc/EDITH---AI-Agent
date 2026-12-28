"""Beam bending: stress, deflection and safety factor for a rectangle, box tube, rod or pipe, held at one or both ends.

Use: s = box_tube(width, height, wall)   (or rectangle(width, height), rod(diameter), pipe(outside, wall); mm)
Use: r = bend(force_n, length_mm, s, e_gpa=68.9, yield_mpa=276, held="one end")   (or "both ends", force in the middle; dict: stress_mpa, deflection_mm, safety)
Words: beam, bending, deflection, stress, cantilever, bracket, tube, stiffness, safety factor, structure, chassis, load, strength
"""
import math

MATERIALS = {"6061-T6": (68.9, 276), "A36 steel": (200, 250), "304 stainless": (193, 215)}  # E in GPa, typical yield in MPa


def rectangle(width, height):
    return width * height ** 3 / 12, height / 2


def box_tube(width, height, wall):
    return (width * height ** 3 - (width - 2 * wall) * (height - 2 * wall) ** 3) / 12, height / 2


def rod(diameter):
    return math.pi * diameter ** 4 / 64, diameter / 2


def pipe(outside, wall):
    return math.pi * (outside ** 4 - (outside - 2 * wall) ** 4) / 64, outside / 2


def bend(force, length, section, e_gpa=68.9, yield_mpa=276, held="one end"):
    """The load is steady and the beam is long and straight. Welds, holes and buckling are not included."""
    inertia, edge = section
    if held == "one end":  # force at the free end
        moment, deflection = force * length, force * length ** 3 / (3 * e_gpa * 1000 * inertia)
    elif held == "both ends":  # resting on both ends, force in the middle
        moment, deflection = force * length / 4, force * length ** 3 / (48 * e_gpa * 1000 * inertia)
    else:
        raise ValueError('held is "one end" or "both ends"')
    stress = moment * edge / inertia
    return {"stress_mpa": stress, "deflection_mm": deflection, "safety": yield_mpa / stress}
