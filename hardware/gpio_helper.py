import os
import sys
import gpiod
from gpiod.line import Direction, Value

CHIP = os.environ.get("GPIO_CHIP", "/dev/gpiochip0")
PINS = [int(p) for p in os.environ.get("GPIO_PINS", "2,3,4,17,27").split(",")]
ACTIVE_HIGH = os.environ.get("GPIO_ACTIVE_HIGH", "1") == "1"

settings = gpiod.LineSettings(
    direction=Direction.OUTPUT,
    output_value=Value.INACTIVE,
    active_low=ACTIVE_HIGH,
)

with gpiod.request_lines(
    CHIP, consumer="smart-home", config={pin: settings for pin in PINS}
) as req:
    print(f"GPIO ready on {CHIP}, pins={PINS}, active_low={ACTIVE_HIGH}", flush=True)
    for line in sys.stdin:
        bits = line.strip()
        if len(bits) != len(PINS):
            continue
        req.set_values(
            {pin: (Value.ACTIVE if b == "1" else Value.INACTIVE) for pin, b in zip(PINS, bits)}
        )