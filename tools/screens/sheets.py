# Puts the pictures of the screens side by side, ten to a sheet and one kind of phone to a sheet, so they can be looked at together. Usage: sheets.py <pictures> <sheets>
import glob, os, subprocess, sys
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
for phone in ("small", "large", "letters"):
    pics = sorted(glob.glob(f"{src}/{phone}--*.png"))
    for i in range(0, len(pics), 10):
        args = ["montage", "-font", "DejaVu-Sans", "-pointsize", "15"]
        for p in pics[i:i + 10]: args += ["-label", os.path.basename(p)[len(phone) + 2:-4], p]
        subprocess.run(args + ["-tile", "5x", "-geometry", "+10+10", "-background", "#8a8a8a", "-quality", "82", f"{dst}/{phone}-{i // 10 + 1:02d}.jpg"], check=False)
print(len(os.listdir(dst)), "sheets")
