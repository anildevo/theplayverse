#!/usr/bin/env python3
"""Create simple PNG icons from SVG using cairosvg or fallback"""
import os
import sys
from pathlib import Path

# Try to use cairosvg if available
try:
    import cairosvg
    HAS_CAIRO = True
except ImportError:
    HAS_CAIRO = False

sizes = [72, 96, 128, 144, 152, 192, 384, 512]
svg_path = Path(__file__).parent / 'images' / 'icon.svg'
output_dir = Path(__file__).parent / 'images'

if HAS_CAIRO:
    print("Using cairosvg to generate icons...")
    for size in sizes:
        png_path = output_dir / f'icon-{size}.png'
        cairosvg.svg2png(url=str(svg_path), write_to=str(png_path), output_width=size, output_height=size)
        print(f"Created {png_path}")
else:
    print("cairosvg not available. Creating placeholder PNGs using PIL...")
    try:
        from PIL import Image, ImageDraw, ImageFont
        HAS_PIL = True
    except ImportError:
        HAS_PIL = False

    if HAS_PIL:
        for size in sizes:
            img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
            draw = ImageDraw.Draw(img)

            # Background gradient simulation
            for y in range(size):
                r = int(0 + (102 * y / size))
                g = int(102 + (102 * y / size))
                b = int(255 + (0 * y / size))
                draw.line([(0, y), (size, y)], fill=(r, g, b, 255))

            # Rounded rect mask
            mask = Image.new('L', (size, size), 0)
            mask_draw = ImageDraw.Draw(mask)
            radius = size // 4
            mask_draw.rounded_rectangle([0, 0, size, size], radius=radius, fill=255)
            img.putalpha(mask)

            # Console shape
            console_w = int(size * 0.75)
            console_h = int(size * 0.39)
            console_x = (size - console_w) // 2
            console_y = int(size * 0.31)

            # Console body
            draw.rounded_rectangle(
                [console_x, console_y, console_x + console_w, console_y + console_h],
                radius=size // 21, fill=(220, 220, 220, 255), outline=(200, 200, 200, 255), width=max(1, size // 128)
            )

            # Screen
            screen_w = int(console_w * 0.83)
            screen_h = int(console_h * 0.5)
            screen_x = console_x + (console_w - screen_w) // 2
            screen_y = console_y + int(console_h * 0.16)
            draw.rounded_rectangle(
                [screen_x, screen_y, screen_x + screen_w, screen_y + screen_h],
                radius=size // 42, fill=(26, 26, 46, 255)
            )

            # "PLAY" text
            try:
                font_size = max(12, size // 14)
                font = ImageFont.truetype("/System/Library/Fonts/SFNS.ttf", font_size)
            except:
                font = ImageFont.load_default()

            text = "PLAY"
            bbox = draw.textbbox((0, 0), text, font=font)
            text_w = bbox[2] - bbox[0]
            text_h = bbox[3] - bbox[1]
            text_x = (size - text_w) // 2
            text_y = screen_y + (screen_h - text_h) // 2 + size // 80
            draw.text((text_x, text_y), text, fill=(0, 255, 136, 230), font=font)

            png_path = output_dir / f'icon-{size}.png'
            img.save(png_path)
            print(f"Created {png_path}")
    else:
        print("Neither cairosvg nor PIL available.")
        print("Please install: pip install cairosvg OR pip install pillow")
        print("Or manually create icons from images/icon.svg")
        sys.exit(1)

print("Done!")
