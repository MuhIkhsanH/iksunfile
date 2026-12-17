const express = require("express");
const cloudinary = require("cloudinary").v2;
const multer = require("multer");
const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const app = express();
const port = 3000;

// Koneksi MongoDB
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("Terhubung ke MongoDB"))
  .catch((err) => console.error("Koneksi MongoDB gagal:", err));

// Schema User
const userSchema = new mongoose.Schema({
  nama: { type: String, required: true },
  password: { type: String, required: true },
  date: { type: Date, default: Date.now },
});

const User = mongoose.model("User", userSchema, "users");

// Konfigurasi Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Konfigurasi Multer (simpan buffer di RAM)
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Sajikan static file dari folder 'public'
app.use(express.static(path.join(__dirname, "public")));

// LOGIN
app.post("/login", async (req, res) => {
  try {
    const { nama, password } = req.body;

    if (!nama || !password) {
      return res.status(400).json({
        success: false,
        pesan: "Nama dan password wajib diisi",
      });
    }

    const user = await User.findOne({ nama });

    if (!user) {
      return res.status(401).json({
        success: false,
        pesan: "Nama atau password salah",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        pesan: "Nama atau password salah",
      });
    }

    const token = jwt.sign(
      { id: user._id, nama: user.nama },
      process.env.JWT_SECRET,
      { expiresIn: "7d" },
    );

    res.status(200).json({
      success: true,
      pesan: "Login berhasil",
      token: token,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      pesan: "Terjadi kesalahan pada server",
    });
  }
});

// Middleware Verifikasi JWT
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      pesan: "Token tidak ditemukan",
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      pesan: "Token tidak valid atau sudah kedaluwarsa",
    });
  }
};

// Helper Stream Upload ke Cloudinary
const uploadToCloudinary = (fileBuffer, options) => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      options,
      (error, result) => {
        if (result) resolve(result);
        else reject(error);
      },
    );
    uploadStream.end(fileBuffer);
  });
};

// 1. GET ALL FILES (Gambar, Raw Document & Media Video/Audio)
app.get("/api/files", verifyToken, async (req, res) => {
  try {
    const images = await cloudinary.api.resources({ resource_type: "image" });
    const rawFiles = await cloudinary.api.resources({ resource_type: "raw" });
    const mediaFiles = await cloudinary.api.resources({ resource_type: "video" });

    res.json({
      success: true,
      images: images.resources,
      rawFiles: rawFiles.resources,
      mediaFiles: mediaFiles.resources,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 2. UPLOAD FILE (Gambar / Raw)
app.post(
  "/api/upload",
  verifyToken,
  upload.single("file"),
  async (req, res) => {
    try {
      await new Promise((resolve) => setTimeout(resolve, 3000));

      if (!req.file) {
        return res
          .status(400)
          .json({ success: false, message: "File tidak ditemukan" });
      }

      const resourceType = req.body.resource_type || "image";
      const options = { resource_type: resourceType };

      if (req.body.public_id && req.body.public_id.trim() !== "") {
        options.public_id = req.body.public_id.trim();
      }

      const result = await uploadToCloudinary(req.file.buffer, options);
      res.json({ success: true, data: result });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  },
);

// 3. DELETE FILE
app.post("/api/delete", verifyToken, async (req, res) => {
  try {
    const { public_id, resource_type } = req.body;
    if (!public_id) {
      return res
        .status(400)
        .json({ success: false, message: "public_id wajib diisi" });
    }

    const result = await cloudinary.uploader.destroy(public_id, {
      resource_type: resource_type || "image",
    });

    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

app.listen(port, () => {
  console.log(`Server berjalan di http://localhost:${port}`);
});
