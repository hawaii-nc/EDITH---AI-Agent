"""Motor and gearbox sizing for a wheeled vehicle: torque per wheel on a slope, wheel speed, motor power and gear ratio.

Use: need = size(mass_kg, slope_deg, wheel_radius_m, speed_mps, wheels, rolling=0.1, accel=0.5, margin=2)   (dict: torque_nm, rpm, watts per wheel)
Use: ratio = gear_ratio(motor_rpm, wheel_rpm); nm = output_torque(motor_nm, ratio, efficiency=0.8)
Words: motor sizing, size a motor, choose a motor, torque, gear ratio, gearbox, slope, hill, climb, wheel torque, drivetrain, motor selection
"""
import math

G = 9.80665


def size(mass, slope, radius, speed, wheels, rolling=0.1, accel=0.5, margin=2.0):
    """rolling: about 0.02 on a hard floor, 0.1 on dirt, 0.2 to 0.3 in loose sand. margin covers uneven load on the wheels."""
    a = math.radians(slope)
    force = mass * (G * math.sin(a) + G * math.cos(a) * rolling + accel)
    torque = force * radius / wheels * margin
    rpm = speed / (2 * math.pi * radius) * 60
    return {"force_n": force, "torque_nm": torque, "rpm": rpm, "watts": torque * rpm * 2 * math.pi / 60}


def gear_ratio(motor_rpm, wheel_rpm):
    return motor_rpm / wheel_rpm


def output_torque(motor_nm, ratio, efficiency=0.8):
    return motor_nm * ratio * efficiency
