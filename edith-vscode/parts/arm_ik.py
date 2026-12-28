"""Two-joint robot arm in a plane: joint angles for a point (inverse kinematics) and back.

Use: angles = solve(x, y, upper, lower, elbow_up=True)   (shoulder and elbow in radians, or None if out of reach); x, y = tip(shoulder, elbow, upper, lower)
Words: arm, inverse kinematics, forward kinematics, ik, manipulator, gripper, joint angles, robot arm, elbow
"""
import math


def tip(shoulder, elbow, upper, lower):
    """Shoulder is measured from the x axis, elbow from the straight line of the upper arm."""
    return (upper * math.cos(shoulder) + lower * math.cos(shoulder + elbow),
            upper * math.sin(shoulder) + lower * math.sin(shoulder + elbow))


def solve(x, y, upper, lower, elbow_up=True):
    bend = (x * x + y * y - upper * upper - lower * lower) / (2 * upper * lower)
    if abs(bend) > 1 + 1e-9:
        return None
    elbow = math.acos(max(-1.0, min(1.0, bend)))
    if elbow_up:
        elbow = -elbow
    shoulder = math.atan2(y, x) - math.atan2(lower * math.sin(elbow), upper + lower * math.cos(elbow))
    return math.remainder(shoulder, 2 * math.pi), elbow
