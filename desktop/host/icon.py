from PIL import Image, ImageDraw

im = Image.new("RGBA", (256, 256))
d = ImageDraw.Draw(im)
d.rounded_rectangle((0, 0, 255, 255), radius=56, fill="#16181f")
d.polygon(
    [
        (50, 47),
        (150, 47),
        (206, 103),
        (155, 154),
        (203, 210),
        (143, 210),
        (97, 154),
        (146, 105),
        (130, 90),
        (50, 90),
    ],
    fill="#b4f873",
)
d.polygon([(50, 115), (91, 115), (91, 210), (50, 210)], fill="#ffffff")
im.save(".tools/icon.ico", sizes=[(s, s) for s in (16, 32, 48, 64, 128, 256)])
