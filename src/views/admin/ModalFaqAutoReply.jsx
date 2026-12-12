import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
  Zap,
  X,
  Plus,
  Edit3,
  Trash2,
  Power,
  Save,
  Search,
  CheckCircle2,
  AlertCircle,
  RotateCw
} from 'lucide-react';
import { toastSuccess, showError, showConfirm } from '../../utils/alert.util';

const normalizeFaqText = (str) =>
  String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const simulateFaqMatch = (messageText, faqs) => {
  const msg = normalizeFaqText(messageText);
  if (!msg || !Array.isArray(faqs) || faqs.length === 0) return null;

  const activeFaqs = faqs.filter((f) => Number(f.is_active) === 1);
  if (activeFaqs.length === 0) return null;

  const paddedMsg = ` ${msg} `;
  let best = null;
  let bestScore = 0;

  for (const faq of activeFaqs) {
    let score = 0;
    const normTitle = normalizeFaqText(faq.pertanyaan);
    if (normTitle && normTitle === msg) {
      score += 5;
    }

    const rawKeywords = String(faq.kata_kunci || '')
      .split(/[,;\n]+/)
      .map(normalizeFaqText)
      .filter(Boolean);
    const uniqueKeywords = Array.from(new Set(rawKeywords));

    for (const kw of uniqueKeywords) {
      if (kw.includes(' ')) {
        if (paddedMsg.includes(` ${kw} `)) score += 3;
      } else if (paddedMsg.includes(` ${kw} `)) {
        score += 2;
      } else if (kw.length >= 4 && msg.includes(kw)) {
        score += 1;
      }
    }

    if (score >= 1) {
      const currPrio = Number(faq.prioritas || 0);
      const bestPrio = best ? Number(best.prioritas || 0) : -Infinity;
      const isBetter =
        score > bestScore ||
        (score === bestScore && currPrio > bestPrio) ||
        (score === bestScore && currPrio === bestPrio && Number(faq.id || 0) < Number(best?.id || Infinity));

      if (isBetter) {
        best = faq;
        bestScore = score;
      }
    }
  }

  return best ? { faq: best, score: bestScore } : null;
};

const EMPTY_FORM = {
  id: null,
  pertanyaan: '',
  kata_kunci: '',
  jawaban: '',
  prioritas: 0,
  is_active: 1
};

export default function ModalFaqAutoReply({ isOpen, onClose, onUpdated }) {
  const [loading, setLoading] = useState(true);
  const [faqs, setFaqs] = useState([]);
  const [setting, setSetting] = useState({
    auto_reply_enabled: 1,
    bot_name: 'Asisten Otomatis Pesantren',
    mark_read_on_auto_reply: 1
  });
  const [savingSetting, setSavingSetting] = useState(false);

  const [form, setForm] = useState(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);
  const [testInput, setTestInput] = useState('');

  const fetchFaqData = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/pesan/faq');
      if (res.data?.success && res.data.data) {
        setFaqs(res.data.data.faqs || []);
        if (res.data.data.setting) {
          setSetting(res.data.data.setting);
        }
      }
    } catch (err) {
      console.warn('Gagal memuat data FAQ:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchFaqData();
    }
  }, [isOpen]);

  const simResult = useMemo(() => simulateFaqMatch(testInput, faqs), [testInput, faqs]);

  if (!isOpen) return null;

  const isEnabled = Number(setting.auto_reply_enabled) === 1;

  const handleToggleGlobal = async () => {
    const nextVal = isEnabled ? 0 : 1;
    try {
      setSavingSetting(true);
      const res = await axios.put('/api/pesan/faq/setting', {
        ...setting,
        auto_reply_enabled: nextVal
      });
      if (res.data?.success) {
        setSetting(res.data.data.setting);
        toastSuccess(nextVal ? 'Auto-Reply FAQ Aktif' : 'Auto-Reply FAQ Nonaktif');
        if (onUpdated) onUpdated();
      }
    } catch (err) {
      showError('Gagal', err.response?.data?.message || err.message);
    } finally {
      setSavingSetting(false);
    }
  };

  const handleSaveSetting = async (e) => {
    e.preventDefault();
    try {
      setSavingSetting(true);
      const res = await axios.put('/api/pesan/faq/setting', setting);
      if (res.data?.success) {
        setSetting(res.data.data.setting);
        toastSuccess('Pengaturan Disimpan');
        if (onUpdated) onUpdated();
      }
    } catch (err) {
      showError('Gagal', err.response?.data?.message || err.message);
    } finally {
      setSavingSetting(false);
    }
  };

  const handleSubmitFaq = async (e) => {
    e.preventDefault();
    if (!form.pertanyaan.trim() || !form.kata_kunci.trim() || !form.jawaban.trim()) {
      showError('Data Belum Lengkap', 'Pertanyaan, kata kunci, dan jawaban wajib diisi.');
      return;
    }

    try {
      setSavingForm(true);
      if (form.id) {
        const res = await axios.put(`/api/pesan/faq/${form.id}`, {
          pertanyaan: form.pertanyaan.trim(),
          kata_kunci: form.kata_kunci.trim(),
          jawaban: form.jawaban.trim(),
          prioritas: Number(form.prioritas || 0),
          is_active: Number(form.is_active) === 1 ? 1 : 0
        });
        if (res.data?.success) {
          toastSuccess('FAQ Diperbarui');
          setForm(EMPTY_FORM);
          await fetchFaqData();
          if (onUpdated) onUpdated();
        }
      } else {
        const res = await axios.post('/api/pesan/faq', {
          pertanyaan: form.pertanyaan.trim(),
          kata_kunci: form.kata_kunci.trim(),
          jawaban: form.jawaban.trim(),
          prioritas: Number(form.prioritas || 0),
          is_active: Number(form.is_active) === 1 ? 1 : 0
        });
        if (res.data?.success) {
          toastSuccess('FAQ Ditambahkan');
          setForm(EMPTY_FORM);
          await fetchFaqData();
          if (onUpdated) onUpdated();
        }
      }
    } catch (err) {
      showError('Gagal Simpan FAQ', err.response?.data?.message || err.message);
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleItemActive = async (item) => {
    const nextActive = Number(item.is_active) === 1 ? 0 : 1;
    try {
      const res = await axios.put(`/api/pesan/faq/${item.id}`, {
        is_active: nextActive
      });
      if (res.data?.success) {
        toastSuccess(nextActive ? 'FAQ Diaktifkan' : 'FAQ Dinonaktifkan');
        await fetchFaqData();
        if (onUpdated) onUpdated();
      }
    } catch (err) {
      showError('Gagal Ubah Status', err.response?.data?.message || err.message);
    }
  };

  const handleDeleteItem = async (item) => {
    const ok = await showConfirm(
      'Hapus FAQ?',
      `Hapus FAQ "${item.pertanyaan}"?`,
      'Ya, Hapus',
      'Batal'
    );
    if (!ok) return;

    try {
      const res = await axios.delete(`/api/pesan/faq/${item.id}`);
      if (res.data?.success) {
        toastSuccess('FAQ Dihapus');
        if (form.id === item.id) setForm(EMPTY_FORM);
        await fetchFaqData();
        if (onUpdated) onUpdated();
      }
    } catch (err) {
      showError('Gagal Hapus FAQ', err.response?.data?.message || err.message);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          width: '100%',
          maxWidth: '920px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.35)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div
          style={{
            padding: '14px 18px',
            background: 'linear-gradient(135deg, #065f46 0%, #0d9488 100%)',
            color: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'rgba(255,255,255,0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Zap size={18} color="#fde047" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#ffffff' }}>
                Auto-Reply FAQ (Kata Kunci)
              </h3>
              <div style={{ fontSize: '0.7rem', color: '#ccfbf1' }}>
                Balas pertanyaan umum wali santri secara otomatis tanpa biaya API
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              disabled={savingSetting}
              onClick={handleToggleGlobal}
              style={{
                padding: '6px 12px',
                borderRadius: '99px',
                border: '1px solid rgba(255,255,255,0.35)',
                background: isEnabled ? '#10b981' : 'rgba(15,23,42,0.45)',
                color: '#ffffff',
                fontSize: '0.72rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer'
              }}
            >
              <Power size={13} />
              {isEnabled ? 'Auto-Reply ON' : 'Auto-Reply OFF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(255,255,255,0.18)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '14px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', background: '#f8fafc' }}>
          {/* Compact Settings Strip */}
          <form
            onSubmit={handleSaveSetting}
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              padding: '10px 12px',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 240px' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
                Nama Pengirim Bot:
              </span>
              <input
                type="text"
                value={setting.bot_name || ''}
                onChange={(e) => setSetting((p) => ({ ...p, bot_name: e.target.value }))}
                placeholder="Asisten Otomatis Pesantren"
                style={{
                  flex: 1,
                  padding: '6px 9px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  outline: 'none'
                }}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.72rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Number(setting.mark_read_on_auto_reply) === 1}
                onChange={(e) => setSetting((p) => ({ ...p, mark_read_on_auto_reply: e.target.checked ? 1 : 0 }))}
              />
              Tandai sudah dibaca admin jika dibalas FAQ
            </label>

            <button
              type="submit"
              disabled={savingSetting}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: 'none',
                background: '#0f172a',
                color: '#ffffff',
                fontSize: '0.72rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer'
              }}
            >
              <Save size={13} /> Simpan Pengaturan
            </button>
          </form>

          {/* Two Column Layout: Form + Simulator & FAQ List */}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 340px) 1fr', gap: '12px', alignItems: 'start' }}>
            {/* Form Tambah / Edit FAQ */}
            <form
              onSubmit={handleSubmitFaq}
              style={{
                background: '#ffffff',
                borderRadius: '14px',
                border: '1px solid #e2e8f0',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '9px'
              }}
            >
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{form.id ? 'Edit FAQ Kata Kunci' : 'Tambah FAQ Baru'}</span>
                {form.id && (
                  <button
                    type="button"
                    onClick={() => setForm(EMPTY_FORM)}
                    style={{ background: '#f1f5f9', border: 'none', color: '#475569', fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', cursor: 'pointer' }}
                  >
                    Batal Edit
                  </button>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#334155', marginBottom: '3px' }}>
                  Judul / Pertanyaan *
                </label>
                <input
                  type="text"
                  value={form.pertanyaan}
                  onChange={(e) => setForm((p) => ({ ...p, pertanyaan: e.target.value }))}
                  placeholder="Contoh: Cara bayar SPP lewat transfer?"
                  style={{ width: '100%', padding: '7px 9px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.75rem', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#334155', marginBottom: '3px' }}>
                  Kata Kunci (pisahkan koma) *
                </label>
                <input
                  type="text"
                  value={form.kata_kunci}
                  onChange={(e) => setForm((p) => ({ ...p, kata_kunci: e.target.value }))}
                  placeholder="spp, transfer, rekening, bayar"
                  style={{ width: '100%', padding: '7px 9px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.75rem', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#334155', marginBottom: '3px' }}>
                    Prioritas
                  </label>
                  <input
                    type="number"
                    value={form.prioritas}
                    onChange={(e) => setForm((p) => ({ ...p, prioritas: e.target.value }))}
                    style={{ width: '100%', padding: '6px 9px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.75rem', boxSizing: 'border-box' }}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.72rem', fontWeight: 700, color: '#334155', marginTop: '16px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Number(form.is_active) === 1}
                    onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked ? 1 : 0 }))}
                  />
                  Aktif
                </label>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#334155', marginBottom: '3px' }}>
                  Jawaban Otomatis *
                </label>
                <textarea
                  rows={4}
                  value={form.jawaban}
                  onChange={(e) => setForm((p) => ({ ...p, jawaban: e.target.value }))}
                  placeholder="Tulis balasan lengkap yang akan dikirim otomatis ke wali santri..."
                  style={{ width: '100%', padding: '7px 9px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.75rem', resize: 'vertical', boxSizing: 'border-box', fontFamily: 'inherit' }}
                  required
                />
              </div>

              <button
                type="submit"
                disabled={savingForm}
                style={{
                  padding: '8px 12px',
                  borderRadius: '9px',
                  border: 'none',
                  background: '#059669',
                  color: '#ffffff',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  cursor: 'pointer'
                }}
              >
                {form.id ? <Save size={14} /> : <Plus size={14} />}
                {savingForm ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Tambah FAQ'}
              </button>
            </form>

            {/* Right Column: Live Simulator + FAQ List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 }}>
              {/* Live Keyword Simulator */}
              <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '9px', padding: '6px 10px' }}>
                  <Search size={14} color="#64748b" />
                  <input
                    type="text"
                    value={testInput}
                    onChange={(e) => setTestInput(e.target.value)}
                    placeholder="Uji kata kunci... (contoh: pak cara bayar spp)"
                    style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: '0.74rem', color: '#0f172a' }}
                  />
                  {testInput && (
                    <button
                      type="button"
                      onClick={() => setTestInput('')}
                      style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {testInput.trim() && (
                  <div style={{ marginTop: '7px', fontSize: '0.72rem' }}>
                    {simResult ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#047857', fontWeight: 700 }}>
                        <CheckCircle2 size={14} />
                        <span>Cocok: &ldquo;{simResult.faq.pertanyaan}&rdquo; (Skor {simResult.score})</span>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#b45309', fontWeight: 700 }}>
                        <AlertCircle size={14} />
                        <span>Tidak ada FAQ cocok (akan masuk ke admin)</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* FAQ List */}
              {loading ? (
                <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '28px', textAlign: 'center', color: '#64748b', fontSize: '0.76rem' }}>
                  <RotateCw size={18} className="animate-spin" style={{ margin: '0 auto 6px', color: '#059669' }} />
                  Memuat daftar FAQ...
                </div>
              ) : faqs.length === 0 ? (
                <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px dashed #cbd5e1', padding: '28px 16px', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                    Belum ada FAQ auto-reply terdaftar
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '3px' }}>
                    Tambahkan pertanyaan, kata kunci, dan jawaban otomatis di formulir sebelah kiri.
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '420px', overflowY: 'auto' }}>
                  {faqs.map((item) => {
                    const kwList = String(item.kata_kunci || '')
                      .split(/[,;\n]+/)
                      .map((k) => k.trim())
                      .filter(Boolean);
                    const active = Number(item.is_active) === 1;

                    return (
                      <div
                        key={item.id}
                        style={{
                          background: '#ffffff',
                          borderRadius: '12px',
                          border: active ? '1px solid #cbd5e1' : '1px dashed #cbd5e1',
                          padding: '10px 12px',
                          opacity: active ? 1 : 0.72,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                          <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a' }}>
                            {item.pertanyaan}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                            <span style={{ fontSize: '0.62rem', fontWeight: 700, background: '#f1f5f9', color: '#475569', padding: '2px 6px', borderRadius: '6px' }}>
                              Prio {item.prioritas || 0}
                            </span>
                            <span style={{ fontSize: '0.62rem', fontWeight: 700, background: '#ecfdf5', color: '#047857', padding: '2px 6px', borderRadius: '6px' }}>
                              Terpakai {item.hit_count || 0}x
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {kwList.map((kw, i) => (
                            <span
                              key={i}
                              style={{
                                fontSize: '0.64rem',
                                fontWeight: 700,
                                background: '#e0f2fe',
                                color: '#0369a1',
                                padding: '2px 7px',
                                borderRadius: '99px'
                              }}
                            >
                              {kw}
                            </span>
                          ))}
                        </div>

                        <div style={{ fontSize: '0.72rem', color: '#475569', whiteSpace: 'pre-wrap', background: '#f8fafc', padding: '6px 8px', borderRadius: '8px' }}>
                          {item.jawaban}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={() => handleToggleItemActive(item)}
                            style={{
                              padding: '4px 9px',
                              borderRadius: '7px',
                              border: '1px solid #cbd5e1',
                              background: active ? '#ecfdf5' : '#f1f5f9',
                              color: active ? '#047857' : '#64748b',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            {active ? 'Aktif' : 'Nonaktif'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setForm({
                                id: item.id,
                                pertanyaan: item.pertanyaan || '',
                                kata_kunci: item.kata_kunci || '',
                                jawaban: item.jawaban || '',
                                prioritas: item.prioritas || 0,
                                is_active: Number(item.is_active) === 1 ? 1 : 0
                              })
                            }
                            style={{
                              padding: '4px 9px',
                              borderRadius: '7px',
                              border: '1px solid #bae6fd',
                              background: '#f0f9ff',
                              color: '#0369a1',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              display: 'flex',
                              alignItems: 'center',
                              gap: '3px',
                              cursor: 'pointer'
                            }}
                          >
                            <Edit3 size={12} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item)}
                            style={{
                              padding: '4px 9px',
                              borderRadius: '7px',
                              border: '1px solid #fecaca',
                              background: '#fef2f2',
                              color: '#dc2626',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              display: 'flex',
                              alignItems: 'center',
                              gap: '3px',
                              cursor: 'pointer'
                            }}
                          >
                            <Trash2 size={12} /> Hapus
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
