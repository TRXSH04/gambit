export interface ShareSnapshotOptions {
  getCanvasDataUrl: () => string | null;
  title: string;
  subtitle?: string;
  accentColor?: string;
  bgColor?: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode canvas frame"));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function captureAndShareSnapshot(
  opts: ShareSnapshotOptions
): Promise<"shared" | "downloaded" | "failed"> {
  if (typeof document === "undefined") return "failed";

  try {
    const dataUrl = opts.getCanvasDataUrl();
    if (!dataUrl) return "failed";

    const img = await loadImage(dataUrl);
    const size = 1080;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "failed";

    const bg = opts.bgColor || "#131416";
    const accent = opts.accentColor || "#d4d7de";

    // Background fill
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Center-crop cover draw of WebGL frame
    const scale = Math.max(size / img.width, size / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.drawImage(img, (size - drawW) * 0.5, (size - drawH) * 0.5, drawW, drawH);

    // Subtle cinema letterbox bars
    const barH = 62;
    ctx.fillStyle = "rgba(4, 5, 7, 0.94)";
    ctx.fillRect(0, 0, size, barH);
    ctx.fillRect(0, size - barH, size, barH);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(0, barH - 1, size, 1);
    ctx.fillRect(0, size - barH, size, 1);

    // Frosted top banner pill
    const titleText = opts.title.toUpperCase();
    const subtitleText = opts.subtitle?.toUpperCase();
    ctx.font = '700 32px "JetBrains Mono", ui-monospace, monospace';
    const titleWidth = ctx.measureText(titleText).width;
    let subWidth = 0;
    if (subtitleText) {
      ctx.font = '600 18px "JetBrains Mono", ui-monospace, monospace';
      subWidth = ctx.measureText(subtitleText).width;
    }

    const pillW = Math.min(size - 96, Math.max(titleWidth, subWidth) + 96);
    const pillH = subtitleText ? 92 : 64;
    const pillX = (size - pillW) * 0.5;
    const pillY = barH + 26;

    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH * 0.5);
    ctx.fillStyle = "rgba(8, 9, 12, 0.9)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    ctx.stroke();

    // Accent side bars inside pill
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, pillX + 22, pillY + 18, 6, pillH - 36, 3);
    ctx.fill();
    drawRoundedRect(ctx, pillX + pillW - 28, pillY + 18, 6, pillH - 36, 3);
    ctx.fill();

    // Banner text
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f4f6fa";
    ctx.font = '700 30px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      titleText,
      size * 0.5,
      subtitleText ? pillY + 34 : pillY + pillH * 0.5,
      pillW - 86
    );
    if (subtitleText) {
      ctx.fillStyle = accent;
      ctx.font = '600 17px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(subtitleText, size * 0.5, pillY + 66, pillW - 86);
    }

    // Discreet bottom-left brand tag
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(236, 238, 242, 0.78)";
    ctx.font = '600 20px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("gambit · play-gambit.vercel.app", 30, size - barH * 0.5);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png")
    );
    if (!blob) return "failed";

    const file = new File([blob], "gambit-snapshot.png", { type: "image/png" });
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: "gambit",
          text: opts.title,
        });
      } catch {
        // User cancelled share sheet
      }
      return "shared";
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gambit-snapshot.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return "downloaded";
  } catch {
    return "failed";
  }
}
