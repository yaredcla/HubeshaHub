const express = require("express");
const multer = require("multer");
const { Readable } = require("stream");
const upload = require("../middleware/upload");
const { requireAuth } = require("../middleware/auth");
const { query } = require("../config/db");
const { cloudinary, assertCloudinaryReady } = require("../config/cloudinary");

const router = express.Router();
const videoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const allowedMimeTypes = new Set(["video/mp4", "video/quicktime", "video/webm"]);
    const allowedExtensions = /\.(mp4|mov|webm)$/i;
    if (!allowedMimeTypes.has(file.mimetype) && !allowedExtensions.test(file.originalname || "")) {
      return cb(new Error("Only MP4, MOV, or WebM video uploads are allowed."));
    }
    return cb(null, true);
  }
});

function handleVideoUpload(req, res, next) {
  videoUpload.single("video")(req, res, (error) => {
    if (error) {
      error.status = 400;
      if (error.code === "LIMIT_FILE_SIZE") {
        error.message = "Tutorial video must be 100 MB or smaller.";
      }
      return next(error);
    }
    return next();
  });
}

function uploadBuffer(fileBuffer, folder) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "image", quality: "auto", fetch_format: "auto" },
      (error, result) => {
        if (error) reject(error);
        else resolve(result);
      }
    );
    Readable.from(fileBuffer).pipe(stream);
  });
}

function uploadVideoBuffer(fileBuffer, folder) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "video" },
      (error, result) => {
        if (error) reject(error);
        else resolve(result);
      }
    );
    Readable.from(fileBuffer).pipe(stream);
  });
}

async function saveSetting(key, value) {
  await query(
    `INSERT INTO site_settings (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value]
  );
}

async function deleteCloudinaryVideo(publicId) {
  if (!publicId) return;
  await cloudinary.uploader.destroy(publicId, { resource_type: "video" });
}

function cloudinaryVideoPlaybackUrl(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url.trim());
    if (!parsed.hostname.endsWith("cloudinary.com") || !parsed.pathname.includes("/video/upload/")) {
      return "";
    }
    if (parsed.pathname.match(/\.(mp4|webm|mov)$/i)) return parsed.toString();
    parsed.pathname = `${parsed.pathname}.mp4`;
    return parsed.toString();
  } catch {
    return "";
  }
}

router.post("/image", requireAuth, upload.single("image"), async (req, res, next) => {
  try {
    assertCloudinaryReady();
    if (!req.file) {
      return res.status(400).json({ message: "Image file is required." });
    }
    const result = await uploadBuffer(req.file.buffer, "china-import-ethiopia");
    res.status(201).json({
      url: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height
    });
  } catch (error) {
    next(error);
  }
});

router.post("/tutorial-video", requireAuth, handleVideoUpload, async (req, res, next) => {
  try {
    assertCloudinaryReady();
    if (!req.file) {
      return res.status(400).json({ message: "Tutorial video file is required." });
    }

    const { rows } = await query("SELECT value FROM site_settings WHERE key = 'tutorial_video_public_id'");
    const oldPublicId = rows[0]?.value || "";
    const result = await uploadVideoBuffer(req.file.buffer, "china-import-ethiopia/tutorial-videos");
    const videoUrl = cloudinaryVideoPlaybackUrl(result.secure_url) || result.secure_url || "";
    await Promise.all([
      saveSetting("tutorial_video_cloudinary_url", videoUrl),
      saveSetting("tutorial_video_public_id", result.public_id || ""),
      saveSetting("tutorial_video_duration", result.duration ? String(result.duration) : ""),
      saveSetting("tutorial_video_format", result.format || ""),
      saveSetting("tutorial_video_enabled", "true")
    ]);
    if (oldPublicId && oldPublicId !== result.public_id) {
      deleteCloudinaryVideo(oldPublicId).catch((error) => {
        console.error("Failed to delete replaced tutorial video from Cloudinary:", error.message);
      });
    }

    res.status(201).json({
      url: videoUrl,
      secure_url: videoUrl,
      publicId: result.public_id,
      duration: result.duration || null,
      format: result.format || ""
    });
  } catch (error) {
    next(error);
  }
});

router.delete("/tutorial-video", requireAuth, async (req, res, next) => {
  try {
    assertCloudinaryReady();
    const { rows } = await query("SELECT value FROM site_settings WHERE key = 'tutorial_video_public_id'");
    const publicId = rows[0]?.value || "";
    if (publicId) {
      await deleteCloudinaryVideo(publicId);
    }
    await Promise.all([
      saveSetting("tutorial_video_cloudinary_url", ""),
      saveSetting("tutorial_video_public_id", ""),
      saveSetting("tutorial_video_duration", ""),
      saveSetting("tutorial_video_format", "")
    ]);
    res.json({ message: "Tutorial video deleted successfully." });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
