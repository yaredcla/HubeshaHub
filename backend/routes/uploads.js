const express = require("express");
const { Readable } = require("stream");
const upload = require("../middleware/upload");
const { requireAuth } = require("../middleware/auth");
const { cloudinary, assertCloudinaryReady } = require("../config/cloudinary");

const router = express.Router();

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

module.exports = router;
