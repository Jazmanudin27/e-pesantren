import React, { useState, useEffect } from "react";
import axios from "axios";
import {
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Save,
  RotateCw,
  ArrowRight,
} from "lucide-react";
import { toastSuccess, showError } from "../../utils/alert.util";

export default function SiklusSppSettingView() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [siklusData, setSiklusData] = useState({
    tgl_terbit_spp: 5,
    tgl_jatuh_tempo_spp: 10,
    apply_to_existing: true,
    keterangan: "",
  });

  const fetchSiklus = async () => {
    try {
      setLoading(true);
      const res = await axios.get("/api/keuangan/admin/siklus-spp");
      if (res.data?.success && res.data?.data) {
        const d = res.data.data;
        setSiklusData((prev) => ({
          ...prev,
          tgl_terbit_spp: Number(d.tgl_terbit_spp || 5),
          tgl_jatuh_tempo_spp: Number(d.tgl_jatuh_tempo_spp || 10),
          keterangan: d.keterangan || "",
        }));
      }
    } catch (err) {
      showError(
        "Gagal Memuat Pengaturan",
        err.response?.data?.message || err.message,
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSiklus();
  }, []);

  const handleSimpanSiklus = async (e) => {
    e?.preventDefault();
    try {
      setSaving(true);
      const res = await axios.post("/api/keuangan/admin/siklus-spp", {
        tgl_terbit_spp: siklusData.tgl_terbit_spp,
        tgl_jatuh_tempo_spp: siklusData.tgl_jatuh_tempo_spp,
        apply_to_existing: siklusData.apply_to_existing,
      });
      if (res.data?.success) {
        toastSuccess(
          "Siklus Tersimpan!",
          res.data.message ||
            "Konfigurasi siklus & jatuh tempo SPP diperbarui.",
        );
        await fetchSiklus();
      }
    } catch (err) {
      showError(
        "Gagal Menyimpan Siklus",
        err.response?.data?.message || err.message,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ paddingBottom: "24px" }}>
      {/* 1. TITLE STRIP */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <Calendar
            size={22}
            className="page-title-icon"
            style={{ color: "#0284c7" }}
          />
          <div>
            <h2>Siklus &amp; Jatuh Tempo SPP</h2>
            <p>
              Atur tanggal terbit tagihan rutin bulanan dan batas akhir
              pembayaran sebelum berstatus tunggakan
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={fetchSiklus}
            disabled={loading}
          >
            <RotateCw size={13} className={loading ? "animate-spin" : ""} />{" "}
            Refresh
          </button>
        </div>
      </div>

      {/* 2. CARD PENGATURAN UTAMA */}
      <div
        className="table-container-card"
        style={{
          maxWidth: "780px",
          background: "#ffffff",
          borderRadius: "14px",
          border: "1px solid #e2e8f0",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "14px 20px",
            background: "linear-gradient(135deg, #0f172a 0%, #0369a1 100%)",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Calendar size={18} />
            <div>
              <div style={{ fontWeight: 800, fontSize: "0.94rem" }}>
                Konfigurasi Siklus Tagihan SPP Bulanan
              </div>
              <div
                style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.8)" }}
              >
                Perubahan berlaku otomatis untuk pengecekan tunggakan di Admin,
                Kasir &amp; Portal Wali
              </div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSimpanSiklus} style={{ padding: "18px 20px" }}>
          {/* Visual Preview Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr auto 1fr",
              gap: "8px",
              alignItems: "center",
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "10px",
              padding: "12px 14px",
              marginBottom: "16px",
            }}
          >
            <div
              style={{
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                borderRadius: "8px",
                padding: "8px 10px",
              }}
            >
              <div
                style={{
                  fontSize: "0.66rem",
                  fontWeight: 800,
                  color: "#0369a1",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <CheckCircle2 size={12} /> TGL TERBIT TAGIHAN
              </div>
              <div
                style={{
                  fontSize: "0.95rem",
                  fontWeight: 800,
                  color: "#0f172a",
                  marginTop: "2px",
                }}
              >
                Tanggal {siklusData.tgl_terbit_spp} / bln
              </div>
            </div>

            <ArrowRight size={16} color="#94a3b8" />

            <div
              style={{
                background: "#fffbeb",
                border: "1px solid #fde68a",
                borderRadius: "8px",
                padding: "8px 10px",
              }}
            >
              <div
                style={{
                  fontSize: "0.66rem",
                  fontWeight: 800,
                  color: "#b45309",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <Clock size={12} /> BATAS JATUH TEMPO
              </div>
              <div
                style={{
                  fontSize: "0.95rem",
                  fontWeight: 800,
                  color: "#0f172a",
                  marginTop: "2px",
                }}
              >
                Tanggal {siklusData.tgl_jatuh_tempo_spp} / bln
              </div>
            </div>

            <ArrowRight size={16} color="#94a3b8" />

            <div
              style={{
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: "8px",
                padding: "8px 10px",
              }}
            >
              <div
                style={{
                  fontSize: "0.66rem",
                  fontWeight: 800,
                  color: "#dc2626",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <AlertTriangle size={12} /> STATUS TUNGGAKAN
              </div>
              <div
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 800,
                  color: "#991b1b",
                  marginTop: "3px",
                }}
              >
                Lewat Tgl {siklusData.tgl_jatuh_tempo_spp} = Nunggak
              </div>
            </div>
          </div>

          {/* Input 2 Kolom */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "14px",
              marginBottom: "14px",
            }}
          >
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "0.76rem",
                  fontWeight: 700,
                  color: "#334155",
                  marginBottom: "6px",
                }}
              >
                Tanggal Terbit Tagihan (1–28)
              </label>
              <div
                style={{ display: "flex", alignItems: "center", gap: "8px" }}
              >
                <span
                  style={{
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    color: "#64748b",
                  }}
                >
                  Tgl
                </span>
                <input
                  type="number"
                  min="1"
                  max="28"
                  required
                  value={siklusData.tgl_terbit_spp}
                  onChange={(e) =>
                    setSiklusData({
                      ...siklusData,
                      tgl_terbit_spp: Math.max(
                        1,
                        Math.min(28, parseInt(e.target.value, 10) || 1),
                      ),
                    })
                  }
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: "8px",
                    fontWeight: 800,
                    fontSize: "0.95rem",
                    textAlign: "center",
                    color: "#0f172a",
                  }}
                />
              </div>
              <span
                style={{
                  fontSize: "0.7rem",
                  color: "#64748b",
                  marginTop: "4px",
                  display: "block",
                }}
              >
                Default awal: Tanggal 5 setiap bulan
              </span>
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "0.76rem",
                  fontWeight: 700,
                  color: "#334155",
                  marginBottom: "6px",
                }}
              >
                Batas Jatuh Tempo Pembayaran (1–28)
              </label>
              <div
                style={{ display: "flex", alignItems: "center", gap: "8px" }}
              >
                <span
                  style={{
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    color: "#64748b",
                  }}
                >
                  Tgl
                </span>
                <input
                  type="number"
                  min="1"
                  max="28"
                  required
                  value={siklusData.tgl_jatuh_tempo_spp}
                  onChange={(e) =>
                    setSiklusData({
                      ...siklusData,
                      tgl_jatuh_tempo_spp: Math.max(
                        1,
                        Math.min(28, parseInt(e.target.value, 10) || 1),
                      ),
                    })
                  }
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    border: "1.5px solid #f87171",
                    borderRadius: "8px",
                    fontWeight: 800,
                    fontSize: "0.95rem",
                    textAlign: "center",
                    color: "#b91c1c",
                    background: "#fef2f2",
                  }}
                />
              </div>
              <span
                style={{
                  fontSize: "0.7rem",
                  color: "#ef4444",
                  marginTop: "4px",
                  display: "block",
                }}
              >
                Default awal: Tanggal 10 (lewat tanggal ini otomatis tunggakan)
              </span>
            </div>
          </div>

          <div
            style={{
              background: "#f8fafc",
              padding: "10px 12px",
              borderRadius: "8px",
              border: "1px solid #e2e8f0",
              marginBottom: "16px",
            }}
          >
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                cursor: "pointer",
                fontSize: "0.78rem",
                fontWeight: 600,
                color: "#334155",
              }}
            >
              <input
                type="checkbox"
                checked={siklusData.apply_to_existing}
                onChange={(e) =>
                  setSiklusData({
                    ...siklusData,
                    apply_to_existing: e.target.checked,
                  })
                }
                style={{
                  accentColor: "#0284c7",
                  width: "15px",
                  height: "15px",
                }}
              />
              Terapkan perubahan tanggal jatuh tempo ini ke semua tagihan SPP
              yang belum lunas
            </label>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="submit"
              disabled={saving || loading}
              className="btn btn-primary"
              style={{
                background: "#0284c7",
                borderColor: "#0284c7",
                padding: "9px 18px",
                fontSize: "0.82rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Save size={14} /> {saving ? "Menyimpan..." : "Simpan Pengaturan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
