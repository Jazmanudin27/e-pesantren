import React, { useState, useEffect } from "react";
import axios from "axios";
import { Heart, X, Search, Trash2, Eye, EyeOff, RotateCw } from "lucide-react";
import { toastSuccess, toastError, showConfirm } from "../../../utils/alert.util";

export default function ModalAnakYatim({ isOpen, onClose, onUpdated }) {
  const [activeTab, setActiveTab] = useState("pilih"); // 'pilih' | 'daftar'
  const [santriList, setSantriList] = useState([]);
  const [anakYatimList, setAnakYatimList] = useState([]);
  const [loadingSantri, setLoadingSantri] = useState(false);
  const [loadingYatim, setLoadingYatim] = useState(false);

  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteMode, setDeleteMode] = useState("semua"); // 'semua' | 'belum_dibayar'
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchSantri = async () => {
    try {
      setLoadingSantri(true);
      const res = await axios.get("/api/santri?all=true&limit=all");
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setSantriList(list);
    } catch (err) {
      console.warn("Gagal memuat daftar santri:", err.message);
    } finally {
      setLoadingSantri(false);
    }
  };

  const fetchAnakYatimList = async () => {
    try {
      setLoadingYatim(true);
      const res = await axios.get("/api/keuangan/admin/anak-yatim");
      if (res.data?.success && Array.isArray(res.data?.data)) {
        setAnakYatimList(res.data.data);
      }
    } catch (err) {
      console.warn("Gagal memuat daftar Anak Yatim:", err.message);
    } finally {
      setLoadingYatim(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab("pilih");
    setSearch("");
    setSelectedIds([]);
    setDeleteMode("semua");
    setPin("");
    setShowPin(false);
    setErrorMsg("");

    if (santriList.length === 0) {
      fetchSantri();
    }
    fetchAnakYatimList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const anakYatimIdSet = new Set(anakYatimList.map((y) => String(y.id)));

  const filteredCandidates = santriList.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (s.nama_santri || "").toLowerCase().includes(q) ||
      (s.nis || "").toLowerCase().includes(q) ||
      (s.nama_sekolah || "").toLowerCase().includes(q) ||
      (s.nama_asrama || "").toLowerCase().includes(q)
    );
  });

  const toggleSantri = (id) => {
    const idStr = String(id);
    setSelectedIds((prev) =>
      prev.includes(idStr)
        ? prev.filter((item) => item !== idStr)
        : [...prev, idStr],
    );
  };

  const handleSubmitDelete = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (selectedIds.length === 0) {
      setErrorMsg("Pilih minimal 1 santri Anak Yatim terlebih dahulu.");
      return;
    }
    const cleanPin = String(pin || "").trim();
    if (!cleanPin) {
      setErrorMsg("Masukkan PIN keamanan hapus tagihan.");
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg("");
      const res = await axios.post(
        "/api/keuangan/admin/anak-yatim/hapus-tagihan",
        {
          santri_ids: selectedIds.map((v) => Number(v)),
          mode: deleteMode,
          pin: cleanPin,
        },
      );
      toastSuccess(
        res?.data?.message ||
          "Santri ditandai Anak Yatim & tagihan berhasil dihapus.",
      );
      setSelectedIds([]);
      setPin("");
      setShowPin(false);
      setActiveTab("daftar");
      await fetchAnakYatimList();
      if (onUpdated) onUpdated();
    } catch (err) {
      setPin("");
      setErrorMsg(
        err.response?.data?.message ||
          err.message ||
          "Gagal memproses bebas tagihan Anak Yatim.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnsetYatim = async (item) => {
    if (!item?.id) return;
    const confirmed = await showConfirm(
      "Cabut Status Anak Yatim?",
      `Status Anak Yatim untuk ${item.nama_santri} (${item.nis || "-"}) akan dicabut. Santri akan kembali ikut Generate Tagihan massal.`,
      "Ya, Cabut",
      "Batal",
    );
    if (!confirmed) return;

    try {
      const res = await axios.delete(
        `/api/keuangan/admin/anak-yatim/${item.id}`,
      );
      toastSuccess(
        res?.data?.message || "Status Anak Yatim santri berhasil dicabut.",
      );
      await fetchAnakYatimList();
      if (onUpdated) onUpdated();
    } catch (err) {
      toastError(
        err.response?.data?.message ||
          err.message ||
          "Gagal mencabut status Anak Yatim.",
      );
    }
  };

  const handleQuickClear = (santriId) => {
    setSelectedIds([String(santriId)]);
    setDeleteMode("semua");
    setPin("");
    setErrorMsg("");
    setActiveTab("pilih");
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.58)",
        backdropFilter: "blur(3px)",
        zIndex: 10050,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "12px",
      }}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          width: "100%",
          maxWidth: "460px",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.35)",
          border: "1px solid #fecdd3",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 16px",
            background: "linear-gradient(135deg, #be123c 0%, #e11d48 100%)",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "10px",
                background: "rgba(255,255,255,0.2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Heart size={17} />
            </div>
            <div>
              <h3
                style={{
                  margin: 0,
                  fontSize: "0.94rem",
                  fontWeight: 800,
                  color: "#ffffff",
                }}
              >
                Bebas Tagihan Anak Yatim
              </h3>
              <p
                style={{
                  margin: "2px 0 0 0",
                  fontSize: "0.69rem",
                  color: "rgba(255,255,255,0.9)",
                }}
              >
                Kosongkan tagihan &amp; kecualikan generate massal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            style={{
              background: "rgba(255,255,255,0.18)",
              border: "none",
              color: "#ffffff",
              borderRadius: "8px",
              width: "30px",
              height: "30px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            borderBottom: "1px solid #e2e8f0",
            background: "#f8fafc",
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab("pilih")}
            style={{
              border: "none",
              background: "transparent",
              padding: "10px 8px",
              fontSize: "0.78rem",
              fontWeight: 800,
              cursor: "pointer",
              borderBottom:
                activeTab === "pilih"
                  ? "2.5px solid #be123c"
                  : "2.5px solid transparent",
              color: activeTab === "pilih" ? "#be123c" : "#64748b",
            }}
          >
            Pilih &amp; Hapus
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("daftar");
              fetchAnakYatimList();
            }}
            style={{
              border: "none",
              background: "transparent",
              padding: "10px 8px",
              fontSize: "0.78rem",
              fontWeight: 800,
              cursor: "pointer",
              borderBottom:
                activeTab === "daftar"
                  ? "2.5px solid #be123c"
                  : "2.5px solid transparent",
              color: activeTab === "daftar" ? "#be123c" : "#64748b",
            }}
          >
            Daftar Yatim ({anakYatimList.length})
          </button>
        </div>

        {activeTab === "pilih" ? (
          <form
            onSubmit={handleSubmitDelete}
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              minHeight: 0,
            }}
          >
            <div
              style={{
                padding: "12px 14px",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              {/* Search & Checklist Santri */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "6px",
                  }}
                >
                  <label
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 800,
                      color: "#334155",
                    }}
                  >
                    1. Pilih Santri ({selectedIds.length} dipilih)
                  </label>
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#be123c",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      Hapus Pilihan
                    </button>
                  )}
                </div>

                <div style={{ position: "relative" }}>
                  <Search
                    size={14}
                    style={{
                      position: "absolute",
                      left: "10px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "#94a3b8",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Cari Nama / NIS / Sekolah / Asrama..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "8px 10px 8px 32px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.78rem",
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                <div
                  style={{
                    marginTop: "8px",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    maxHeight: "210px",
                    overflowY: "auto",
                    background: "#ffffff",
                  }}
                >
                  {loadingSantri ? (
                    <div
                      style={{
                        padding: "18px",
                        textAlign: "center",
                        fontSize: "0.76rem",
                        color: "#64748b",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                      }}
                    >
                      <RotateCw size={13} className="animate-spin" />
                      Memuat daftar santri...
                    </div>
                  ) : filteredCandidates.length === 0 ? (
                    <div
                      style={{
                        padding: "18px",
                        textAlign: "center",
                        fontSize: "0.76rem",
                        color: "#94a3b8",
                      }}
                    >
                      Tidak ada santri yang cocok.
                    </div>
                  ) : (
                    filteredCandidates.slice(0, 120).map((s) => {
                      const idStr = String(s.id);
                      const isChecked = selectedIds.includes(idStr);
                      const isAlreadyYatim = anakYatimIdSet.has(idStr);
                      return (
                        <label
                          key={s.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                            padding: "8px 10px",
                            borderBottom: "1px solid #f1f5f9",
                            cursor: "pointer",
                            background: isChecked ? "#fff1f2" : "#ffffff",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSantri(s.id)}
                            style={{
                              width: "16px",
                              height: "16px",
                              accentColor: "#be123c",
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "6px",
                                flexWrap: "wrap",
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "0.78rem",
                                  fontWeight: 700,
                                  color: "#0f172a",
                                }}
                              >
                                {s.nama_santri}
                              </span>
                              {isAlreadyYatim && (
                                <span
                                  style={{
                                    fontSize: "0.62rem",
                                    fontWeight: 700,
                                    background: "#dcfce7",
                                    color: "#166534",
                                    padding: "1px 6px",
                                    borderRadius: "999px",
                                  }}
                                >
                                  Sudah Yatim
                                </span>
                              )}
                            </div>
                            <div
                              style={{
                                fontSize: "0.68rem",
                                color: "#64748b",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              NIS: {s.nis || "-"} • {s.nama_sekolah || "-"} •{" "}
                              {s.nama_asrama || "-"}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                  {filteredCandidates.length > 120 && (
                    <div
                      style={{
                        padding: "7px 10px",
                        fontSize: "0.68rem",
                        color: "#64748b",
                        background: "#f8fafc",
                        textAlign: "center",
                      }}
                    >
                      Menampilkan 120 dari {filteredCandidates.length} santri.
                      Persempit pencarian.
                    </div>
                  )}
                </div>
              </div>

              {/* Mode Hapus */}
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "0.75rem",
                    fontWeight: 800,
                    color: "#334155",
                    marginBottom: "6px",
                  }}
                >
                  2. Mode Penghapusan
                </label>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "7px",
                  }}
                >
                  <label
                    style={{
                      border:
                        deleteMode === "semua"
                          ? "2px solid #be123c"
                          : "1px solid #cbd5e1",
                      background:
                        deleteMode === "semua" ? "#fff1f2" : "#ffffff",
                      borderRadius: "10px",
                      padding: "9px 10px",
                      cursor: "pointer",
                      display: "flex",
                      gap: "8px",
                      alignItems: "flex-start",
                    }}
                  >
                    <input
                      type="radio"
                      name="mobileYatimDeleteMode"
                      checked={deleteMode === "semua"}
                      onChange={() => setDeleteMode("semua")}
                      style={{ marginTop: "2px", accentColor: "#be123c" }}
                    />
                    <div>
                      <div
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 800,
                          color: "#0f172a",
                        }}
                      >
                        Kosongkan Semua Tagihan &amp; Histori
                      </div>
                      <div
                        style={{
                          fontSize: "0.67rem",
                          color: "#64748b",
                          marginTop: "2px",
                        }}
                      >
                        Hapus seluruh tagihan dan riwayat bayar agar kosong.
                      </div>
                    </div>
                  </label>

                  <label
                    style={{
                      border:
                        deleteMode === "belum_dibayar"
                          ? "2px solid #be123c"
                          : "1px solid #cbd5e1",
                      background:
                        deleteMode === "belum_dibayar" ? "#fff1f2" : "#ffffff",
                      borderRadius: "10px",
                      padding: "9px 10px",
                      cursor: "pointer",
                      display: "flex",
                      gap: "8px",
                      alignItems: "flex-start",
                    }}
                  >
                    <input
                      type="radio"
                      name="mobileYatimDeleteMode"
                      checked={deleteMode === "belum_dibayar"}
                      onChange={() => setDeleteMode("belum_dibayar")}
                      style={{ marginTop: "2px", accentColor: "#be123c" }}
                    />
                    <div>
                      <div
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 800,
                          color: "#0f172a",
                        }}
                      >
                        Hanya Tagihan Belum Dibayar
                      </div>
                      <div
                        style={{
                          fontSize: "0.67rem",
                          color: "#64748b",
                          marginTop: "2px",
                        }}
                      >
                        Tagihan lunas tetap disimpan.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* PIN Keamanan */}
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "0.75rem",
                    fontWeight: 800,
                    color: "#334155",
                    marginBottom: "6px",
                  }}
                >
                  3. PIN Keamanan Hapus Tagihan
                </label>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <input
                    type={showPin ? "text" : "password"}
                    placeholder="Masukkan PIN hapus tagihan..."
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.8rem",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    style={{
                      padding: "8px 10px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      background: "#f8fafc",
                      color: "#475569",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  style={{
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    borderRadius: "8px",
                    padding: "8px 10px",
                    fontSize: "0.73rem",
                    color: "#dc2626",
                    fontWeight: 700,
                  }}
                >
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: "10px 14px",
                background: "#f8fafc",
                borderTop: "1px solid #e2e8f0",
                display: "flex",
                gap: "8px",
              }}
            >
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                style={{
                  flex: 1,
                  padding: "10px",
                  borderRadius: "10px",
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  color: "#475569",
                  fontWeight: 700,
                  fontSize: "0.78rem",
                  cursor: "pointer",
                }}
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={submitting || selectedIds.length === 0}
                style={{
                  flex: 2,
                  padding: "10px",
                  borderRadius: "10px",
                  border: "none",
                  background:
                    submitting || selectedIds.length === 0
                      ? "#fda4af"
                      : "#be123c",
                  color: "#ffffff",
                  fontWeight: 800,
                  fontSize: "0.78rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  cursor:
                    submitting || selectedIds.length === 0
                      ? "not-allowed"
                      : "pointer",
                }}
              >
                <Trash2 size={14} />{" "}
                {submitting
                  ? "Memproses..."
                  : `Hapus Tagihan (${selectedIds.length})`}
              </button>
            </div>
          </form>
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              minHeight: 0,
            }}
          >
            <div
              style={{
                padding: "12px 14px",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div
                style={{
                  background: "#fff1f2",
                  border: "1px solid #fecdd3",
                  borderRadius: "8px",
                  padding: "8px 10px",
                  fontSize: "0.72rem",
                  color: "#9f1239",
                  fontWeight: 600,
                  lineHeight: 1.35,
                }}
              >
                Santri di daftar ini otomatis dilewati saat{" "}
                <b>Generate Tagihan</b> massal.
              </div>

              {loadingYatim ? (
                <div
                  style={{
                    padding: "22px",
                    textAlign: "center",
                    fontSize: "0.78rem",
                    color: "#64748b",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                  }}
                >
                  <RotateCw size={14} className="animate-spin" />
                  Memuat daftar Anak Yatim...
                </div>
              ) : anakYatimList.length === 0 ? (
                <div
                  style={{
                    padding: "24px 12px",
                    textAlign: "center",
                    fontSize: "0.76rem",
                    color: "#94a3b8",
                    border: "1px dashed #cbd5e1",
                    borderRadius: "10px",
                  }}
                >
                  Belum ada santri yang ditandai sebagai Anak Yatim.
                </div>
              ) : (
                <div
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    overflow: "hidden",
                  }}
                >
                  {anakYatimList.map((item) => {
                    const jmlTagihan = Number(item.jumlah_tagihan || 0);
                    return (
                      <div
                        key={item.id}
                        style={{
                          padding: "10px 12px",
                          borderBottom: "1px solid #f1f5f9",
                          display: "flex",
                          flexDirection: "column",
                          gap: "8px",
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontSize: "0.8rem",
                              fontWeight: 700,
                              color: "#0f172a",
                            }}
                          >
                            {item.nama_santri}
                          </div>
                          <div
                            style={{
                              fontSize: "0.69rem",
                              color: "#64748b",
                              marginTop: "2px",
                            }}
                          >
                            NIS: {item.nis || "-"} • {item.nama_sekolah} •{" "}
                            {item.nama_asrama}
                          </div>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            flexWrap: "wrap",
                          }}
                        >
                          {jmlTagihan === 0 ? (
                            <span
                              style={{
                                fontSize: "0.67rem",
                                fontWeight: 700,
                                background: "#dcfce7",
                                color: "#166534",
                                padding: "3px 8px",
                                borderRadius: "999px",
                              }}
                            >
                              0 Tagihan (Kosong)
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: "0.67rem",
                                fontWeight: 700,
                                background: "#fee2e2",
                                color: "#991b1b",
                                padding: "3px 8px",
                                borderRadius: "999px",
                              }}
                            >
                              {jmlTagihan} Tagihan
                            </span>
                          )}
                          <div style={{ display: "flex", gap: "6px" }}>
                            {jmlTagihan > 0 && (
                              <button
                                type="button"
                                onClick={() => handleQuickClear(item.id)}
                                style={{
                                  fontSize: "0.69rem",
                                  fontWeight: 700,
                                  padding: "4px 9px",
                                  borderRadius: "6px",
                                  background: "#be123c",
                                  color: "#ffffff",
                                  border: "none",
                                  cursor: "pointer",
                                }}
                              >
                                Kosongkan
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleUnsetYatim(item)}
                              style={{
                                fontSize: "0.69rem",
                                fontWeight: 700,
                                padding: "4px 9px",
                                borderRadius: "6px",
                                background: "#ffffff",
                                color: "#475569",
                                border: "1px solid #cbd5e1",
                                cursor: "pointer",
                              }}
                            >
                              Cabut Status
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div
              style={{
                padding: "10px 14px",
                background: "#f8fafc",
                borderTop: "1px solid #e2e8f0",
                display: "flex",
              }}
            >
              <button
                type="button"
                onClick={onClose}
                style={{
                  width: "100%",
                  padding: "10px",
                  borderRadius: "10px",
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  color: "#475569",
                  fontWeight: 700,
                  fontSize: "0.78rem",
                  cursor: "pointer",
                }}
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
