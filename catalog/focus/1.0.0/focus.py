"""Turn a task list into a time-blocked daily plan."""

from datetime import datetime, timedelta
import json
from pathlib import Path
import sys


def plan(data):
    cursor = datetime.strptime(data.get("start", "09:00"), "%H:%M")
    pause = data.get("break_minutes", 5)
    if type(pause) is not int or not 0 <= pause <= 60:
        raise ValueError("Breaks must be 0–60 minutes")
    for task, minutes in data["tasks"]:
        if type(minutes) is not int or not 1 <= minutes <= 480:
            raise ValueError("Tasks must be 1–480 minutes")
        end = cursor + timedelta(minutes=minutes)
        if end.day != 1:
            raise ValueError("Plan crosses midnight")
        yield f"{cursor:%H:%M} – {end:%H:%M}  {task}"
        cursor = end + timedelta(minutes=pause)


if __name__ == "__main__":
    print(*plan(json.loads(Path(sys.argv[1]).read_text())), sep="\n")
