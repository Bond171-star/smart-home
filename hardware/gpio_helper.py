import os
import signal
import sys
import gpiod
from gpiod.line import Direction, Value


def env_flag(name, default):
    return os.environ.get(name, default).strip().lower() in ("1", "true", "yes", "on")


CHIP = os.environ.get("GPIO_CHIP", "/dev/gpiochip0")
PINS = [int(p) for p in os.environ.get("GPIO_PINS", "2,3,4,17,27").split(",")]
# GPIO_ACTIVE_LOW=1 : รีเลย์ทำงานเมื่อขาเป็น LOW (โมดูล Active-Low)
# GPIO_ACTIVE_LOW=0 : รีเลย์ทำงานเมื่อขาเป็น HIGH (โมดูล Active-High)
ACTIVE_LOW = env_flag("GPIO_ACTIVE_LOW", "1")

# ให้ Node เป็นฝ่ายปิด stdin เพื่อให้โปรแกรมนี้จบเองอย่างสะอาด ไม่มี KeyboardInterrupt
signal.signal(signal.SIGINT, signal.SIG_IGN)
signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

settings = gpiod.LineSettings(
    direction=Direction.OUTPUT,
    output_value=Value.INACTIVE,
    active_low=ACTIVE_LOW,
)

with gpiod.request_lines(
    CHIP, consumer="smart-home", config={pin: settings for pin in PINS}
) as req:
    print(f"GPIO ready on {CHIP}, pins={PINS}, active_low={ACTIVE_LOW}", flush=True)
    for line in sys.stdin:
        bits = line.strip()
        if len(bits) != len(PINS) or any(b not in "01" for b in bits):
            continue
        req.set_values(
            {pin: (Value.ACTIVE if b == "1" else Value.INACTIVE) for pin, b in zip(PINS, bits)}
        )