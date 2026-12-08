import React, { useState, useEffect } from 'react';
import axios from 'axios';
import QRCode from 'qrcode';
import { 
  CreditCard, 
  QrCode, 
  CheckCircle, 
  AlertCircle, 
  Clock, 
  FileText, 
  ChevronRight, 
  Copy, 
  RotateCw, 
  Check, 
  ExternalLink, 
  Download, 
  Printer, 
  ArrowLeft,
  Building,
  ShieldCheck,
  Sparkles,
  Info,
  UploadCloud,
  Landmark,
  X,
  ZoomIn,
  Image as ImageIcon,
  Send
} from 'lucide-react';
import { toastSuccess, showError, showSuccess } from '../../utils/alert.util';

export default function TabTagihanKeuangan({ santriId, onBack }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [activeSubTab, setActiveSubTab] = useState('tagihan'); // 'tagihan' | 'riwayat'

  // Selected Items for Payment Checkout
  // Format: { [tagihanId]: { selected: boolean, nominal: number } }
  const [selectedItems, setSelectedItems] = useState({});

  // Checkout State
  const [processing, setProcessing] = useState(false);
  const [activeTrx, setActiveTrx] = useState(null);
  const [isPendingModalOpen, setIsPendingModalOpen] = useState(true);

  // Kuitansi Modal State
  const [isKuitansiOpen, setIsKuitansiOpen] = useState(false);
  const [kuitansiData, setKuitansiData] = useState(null);
  const [loadingKuitansi, setLoadingKuitansi] = useState(false);

  // Transfer Manual (Multi-Rekening + Upload Bukti) State
  const [isMethodPickerOpen, setIsMethodPickerOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [selectedRekeningId, setSelectedRekeningId] = useState('');
  const [namaPengirim, setNamaPengirim] = useState('');
  const [catatanWali, setCatatanWali] = useState('');
  const [buktiPreview, setBuktiPreview] = useState('');
  const [compressingImage, setCompressingImage] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState('');

  const compressImageToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = (ev) => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid'));
      img.onload = () => {
        const maxDim = 1000;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  const handleSelectBuktiFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showError('Format Salah', 'Silakan pilih file foto/gambar bukti transfer (JPG/PNG).');
      return;
    }
    try {
      setCompressingImage(true);
      const dataUrl = await compressImageToDataUrl(file);
      setBuktiPreview(dataUrl);
    } catch (err) {
      showError('Gagal Memproses Foto', err.message);
    } finally {
      setCompressingImage(false);
    }
  };

  const cleanJudul = (str = '') => {
    return String(str || '').replace(/\s*\([^)]*\)/g, '').trim();
  };

  const fetchKeuangan = async () => {
    try {
      setLoading(true);
      const url = santriId ? `/api/keuangan/wali/dashboard?santri_id=${santriId}` : '/api/keuangan/wali/dashboard';
      const res = await axios.get(url);
      if (res.data?.success) {
        const rawPending = res.data.data?.transaksiPending || null;
        const isManualPending =
          rawPending &&
          (rawPending.metode_pembayaran === 'Transfer' ||
            Boolean(rawPending.bukti_transfer) ||
            String(rawPending.channel_pembayaran || '').toLowerCase().includes('transfer manual'));
        const cleanData = {
          ...res.data.data,
          transaksiPending: isManualPending ? null : rawPending
        };
        setData(cleanData);
        if (cleanData.transaksiPending) {
          setIsPendingModalOpen(true);
        }
      }
    } catch (err) {
      console.warn('Gagal memuat keuangan:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchKeuangan();
  }, [santriId]);

  // Toggle selection for a tagihan
  const handleToggleItem = (tagihan) => {
    const sisa = parseFloat(tagihan.sisa_tagihan || 0);
    if (sisa <= 0) return;

    setSelectedItems(prev => {
      const isSelected = prev[tagihan.id]?.selected;
      if (isSelected) {
        const next = { ...prev };
        delete next[tagihan.id];
        return next;
      } else {
        return {
          ...prev,
          [tagihan.id]: {
            selected: true,
            nominal: sisa,
            judul: cleanJudul(tagihan.judul_tagihan),
            kategori: tagihan.kategori,
            sisa_tagihan: sisa
          }
        };
      }
    });
  };

  // Select all monthly bills (SPP)
  const handleSelectAllBulanan = () => {
    const bulananItems = data?.tagihanBulanan?.filter(t => parseFloat(t.sisa_tagihan) > 0) || [];
    const allSelected = bulananItems.every(t => selectedItems[t.id]?.selected);

    setSelectedItems(prev => {
      const next = { ...prev };
      bulananItems.forEach(t => {
        if (allSelected) {
          delete next[t.id];
        } else {
          next[t.id] = {
            selected: true,
            nominal: parseFloat(t.sisa_tagihan),
            judul: t.judul_tagihan,
            kategori: t.kategori,
            sisa_tagihan: parseFloat(t.sisa_tagihan)
          };
        }
      });
      return next;
    });
  };

  // Calculate total selected
  const totalSelectedBayar = Object.values(selectedItems).reduce((acc, curr) => acc + (curr.nominal || 0), 0);
  const countSelected = Object.keys(selectedItems).length;

  const transferManualConfig = data?.transferManualConfig || {
    mode_pembayaran_wali: 'manual',
    instruksi_transfer_manual: '',
    rekening_list: []
  };
  const rekeningAktifList = transferManualConfig.rekening_list || [];
  const midtransEnabled = Boolean(transferManualConfig.midtrans_enabled);
  const modePembayaranWali = midtransEnabled ? (transferManualConfig.mode_pembayaran_wali || 'manual') : 'manual';

  // Jalankan Midtrans Snap Checkout
  const executeMidtransCheckout = async () => {
    try {
      setProcessing(true);
      const itemsPayload = Object.entries(selectedItems).map(([tId, val]) => ({
        tagihan_id: parseInt(tId),
        nominal: val.nominal
      }));

      const res = await axios.post('/api/keuangan/wali/bayar', {
        santri_id: santriId || data?.santri?.id,
        items: itemsPayload,
        metode_pembayaran: 'QRIS',
        channel_pembayaran: 'Midtrans Snap'
      });

      if (res.data?.success) {
        const trx = res.data.data;
        setActiveTrx(trx);

        // Langsung luncurkan popup resmi Midtrans Snap tanpa modal tambahan
        if (trx.snap_token && window.snap) {
          window.snap.pay(trx.snap_token, {
            onSuccess: function (result) {
              toastSuccess('Pembayaran Berhasil!', 'Pembayaran via Midtrans berhasil.');
              setSelectedItems({});
              fetchKeuangan();
            },
            onPending: function (result) {
              toastSuccess('Menunggu Pembayaran', 'Silakan selesaikan pembayaran sesuai petunjuk Midtrans.');
              fetchKeuangan();
            },
            onError: function (result) {
              showError('Pembayaran Gagal', result?.status_message || 'Transaksi gagal.');
            },
            onClose: function () {
              fetchKeuangan();
            }
          });
        } else if (trx.payment_url) {
          window.open(trx.payment_url, '_blank');
        } else {
          showError('Gagal', 'Token pembayaran Midtrans tidak ditemukan.');
        }
      }
    } catch (err) {
      showError('Gagal Membuat Transaksi', err.response?.data?.message || err.message);
    } finally {
      setProcessing(false);
    }
  };

  const openTransferManualModal = () => {
    if (rekeningAktifList.length > 0 && !selectedRekeningId) {
      setSelectedRekeningId(String(rekeningAktifList[0].id));
    }
    if (!namaPengirim && data?.santri?.nama_wali) {
      setNamaPengirim(data.santri.nama_wali);
    }
    setIsManualModalOpen(true);
  };

  // Start Checkout Process
  const handleMulaiCheckout = async () => {
    if (countSelected === 0 || totalSelectedBayar <= 0) {
      showError('Pilih Tagihan', 'Silakan centang minimal satu tagihan atau komponen biaya yang ingin dibayar.');
      return;
    }

    if (modePembayaranWali === 'manual') {
      openTransferManualModal();
      return;
    }

    if (modePembayaranWali === 'keduanya') {
      setIsMethodPickerOpen(true);
      return;
    }

    await executeMidtransCheckout();
  };

  // Submit Transfer Manual + Bukti Transfer
  const handleSubmitTransferManual = async (e) => {
    if (e) e.preventDefault();
    if (!selectedRekeningId) {
      showError('Pilih Rekening Tujuan', 'Silakan pilih rekening bank tujuan transfer terlebih dahulu.');
      return;
    }
    if (!buktiPreview) {
      showError('Upload Bukti Transfer', 'Foto atau screenshot bukti transfer wajib dilampirkan.');
      return;
    }

    try {
      setProcessing(true);
      const itemsPayload = Object.entries(selectedItems).map(([tId, val]) => ({
        tagihan_id: parseInt(tId),
        nominal: val.nominal
      }));

      const res = await axios.post('/api/keuangan/wali/bayar-manual', {
        santri_id: santriId || data?.santri?.id,
        items: itemsPayload,
        rekening_tujuan_id: parseInt(selectedRekeningId, 10),
        nama_pengirim: namaPengirim.trim(),
        catatan_wali: catatanWali.trim(),
        bukti_transfer_base64: buktiPreview
      });

      if (res.data?.success) {
        toastSuccess('Bukti Transfer Terkirim!', 'Pembayaran menunggu verifikasi & persetujuan bendahara.');
        setSelectedItems({});
        setBuktiPreview('');
        setCatatanWali('');
        setIsManualModalOpen(false);
        fetchKeuangan();
      } else {
        showError('Gagal', res.data?.message || 'Gagal mengirim bukti transfer');
      }
    } catch (err) {
      showError('Gagal Mengirim Transfer', err.response?.data?.message || err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Lanjutkan Pembayaran yang masih Pending
  const handleLanjutkanBayar = async (pendingTrx) => {
    try {
      setProcessing(true);
      let snapToken = pendingTrx?.snap_token;
      let paymentUrl = pendingTrx?.payment_url;

      // Jika snap_token belum ada di memori lokal, minta backend cari/buatkan tokennya
      if (!snapToken) {
        const res = await axios.post('/api/keuangan/wali/lanjutkan', {
          nomor_transaksi: pendingTrx.nomor_transaksi,
          transaksi_id: pendingTrx.id
        });
        if (res.data?.success && res.data?.data?.snap_token) {
          snapToken = res.data.data.snap_token;
          paymentUrl = res.data.data.payment_url;
        } else {
          showError('Gagal Memuat Transaksi', res.data?.message || 'Token pembayaran tidak tersedia.');
          return;
        }
      }

      if (snapToken && window.snap) {
        window.snap.pay(snapToken, {
          onSuccess: function () {
            toastSuccess('Pembayaran Berhasil!', 'Pembayaran via Midtrans berhasil diverifikasi.');
            setSelectedItems({});
            fetchKeuangan();
          },
          onPending: function () {
            toastSuccess('Menunggu Pembayaran', 'Selesaikan pembayaran sebelum batas waktu berakhir.');
            fetchKeuangan();
          },
          onError: function (result) {
            showError('Pembayaran Gagal', result?.status_message || 'Transaksi gagal.');
          },
          onClose: function () {
            fetchKeuangan();
          }
        });
      } else if (paymentUrl) {
        window.open(paymentUrl, '_blank');
      } else {
        showError('Gagal', 'Sistem pop-up Midtrans belum siap.');
      }
    } catch (err) {
      showError('Gagal Melanjutkan Pembayaran', err.response?.data?.message || err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Batalkan Transaksi Pending agar bisa Ganti Metode / Mulai Ulang
  const handleBatalkanTransaksi = async (pendingTrx) => {
    if (!window.confirm('Batalkan transaksi pending ini untuk mengganti metode pembayaran?')) return;
    try {
      setProcessing(true);
      const res = await axios.post('/api/keuangan/wali/batal', {
        nomor_transaksi: pendingTrx.nomor_transaksi,
        transaksi_id: pendingTrx.id
      });
      if (res.data?.success) {
        toastSuccess('Transaksi Dibatalkan', 'Silakan pilih tagihan dan bayar kembali.');
        fetchKeuangan();
      }
    } catch (err) {
      showError('Gagal Membatalkan', err.response?.data?.message || err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Open Receipt
  const handleBukaKuitansi = async (kuitansiNomor, trxId = null) => {
    try {
      setLoadingKuitansi(true);
      setIsKuitansiOpen(true);
      const res = await axios.get(`/api/keuangan/wali/kuitansi?${kuitansiNomor ? `nomor_kuitansi=${kuitansiNomor}` : `transaksi_id=${trxId}`}`);
      if (res.data?.success) {
        setKuitansiData(res.data.data);
      }
    } catch (err) {
      showError('Gagal Memuat Kuitansi', err.response?.data?.message || err.message);
    } finally {
      setLoadingKuitansi(false);
    }
  };

  const copyToClipboard = (text, label = 'Teks') => {
    navigator.clipboard.writeText(String(text));
    toastSuccess('Disalin!', `${label} berhasil disalin ke clipboard.`);
  };

  const formatRp = (val) => `Rp ${parseFloat(val || 0).toLocaleString('id-ID')}`;

  const summary = data?.summary || {};
  const tagihanBulanan = data?.tagihanBulanan || [];
  const biayaAwalMasuk = data?.biayaAwalMasuk || [];
  const riwayat = data?.riwayatTransaksi || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', paddingBottom: '90px' }}>
      
      {/* Top Header Bar Terpadu Emerald Green (Persis Absensi) */}
      <div style={{
        background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
        padding: '16px 16px 20px',
        color: '#ffffff',
        borderBottomLeftRadius: '24px',
        borderBottomRightRadius: '24px',
        boxShadow: '0 8px 20px rgba(5, 150, 105, 0.25)',
        marginBottom: '16px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {onBack && (
              <button 
                onClick={onBack}
                style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, letterSpacing: '-0.3px' }}>
                Tagihan & Pembayaran
              </h2>
            </div>
          </div>

          <button 
            onClick={fetchKeuangan}
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.2)',
              border: 'none',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
            title="Segarkan Data Tagihan"
          >
            <RotateCw size={17} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div style={{ padding: '0 16px' }}>
        {/* HERO STAT CARD TAGIHAN (ROYAL SAPPHIRE FINTECH GRADIENT) */}
        <div style={{
          background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 45%, #172554 100%)',
          borderRadius: '22px',
          padding: '18px 18px 16px',
          color: '#ffffff',
          border: '1px solid rgba(191, 219, 254, 0.45)',
          boxShadow: '0 12px 28px -4px rgba(37, 99, 235, 0.42), 0 4px 10px rgba(0, 0, 0, 0.06)',
          marginBottom: '16px',
          position: 'relative',
          overflow: 'hidden',
          transition: 'all 0.25s ease'
        }}>
          {/* Ambient Glow */}
          <div style={{
            position: 'absolute',
            top: '-30px',
            right: '-30px',
            width: '120px',
            height: '120px',
            borderRadius: '50%',
            background: 'rgba(147, 197, 253, 0.25)',
            filter: 'blur(30px)',
            pointerEvents: 'none'
          }} />

          {/* Watermark */}
          <div style={{
            position: 'absolute',
            right: '-8px',
            bottom: '-12px',
            fontSize: '5.5rem',
            opacity: 0.1,
            userSelect: 'none',
            pointerEvents: 'none'
          }}>
            💳
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px', position: 'relative', zIndex: 2 }}>
            <div>
              <div style={{
                fontSize: '0.62rem',
                fontWeight: 800,
                color: '#bae6fd',
                textTransform: 'uppercase',
                letterSpacing: '0.4px'
              }}>
                TOTAL SELURUH TAGIHAN
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#ffffff', marginTop: '2px', letterSpacing: '-0.3px', textShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>
                {summary.formattedTotalBelumBayar || 'Rp 0'}
              </div>
              <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.85)', marginTop: '2px' }}>
                Biaya makan bulanan &amp; administrasi santri
              </div>
            </div>

            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '12px',
              background: 'rgba(255, 255, 255, 0.2)',
              border: '1px solid rgba(255, 255, 255, 0.35)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              fontSize: '1.25rem',
              boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
            }}>
              💳
            </div>
          </div>

          {/* 2 Mini Counters */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
            position: 'relative',
            zIndex: 2
          }}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.95)',
              padding: '8px 10px',
              borderRadius: '12px',
              boxShadow: '0 4px 10px rgba(0, 0, 0, 0.1)',
              border: '1px solid #ffffff'
            }}>
              <div style={{ fontSize: '0.58rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                Tunggakan Biaya Makan
              </div>
              <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#1d4ed8', marginTop: '2px' }}>
                {summary.formattedBulanan || 'Rp 0'}
              </div>
            </div>

            <div style={{
              background: 'rgba(255, 255, 255, 0.95)',
              padding: '8px 10px',
              borderRadius: '12px',
              boxShadow: '0 4px 10px rgba(0, 0, 0, 0.1)',
              border: '1px solid #ffffff'
            }}>
              <div style={{ fontSize: '0.58rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                Sisa Biaya Awal
              </div>
              <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#d97706', marginTop: '2px' }}>
                {summary.formattedSisaBiayaMasuk || 'Rp 0'}
              </div>
            </div>
          </div>
        </div>

        {/* 2 SEGMENT TABS: TAGIHAN AKTIF & RIWAYAT PEMBAYARAN */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '4px',
          background: '#e2e8f0',
          padding: '3px',
          borderRadius: '12px',
          marginBottom: '2px'
        }}>
          <button
            type="button"
            onClick={() => setActiveSubTab('tagihan')}
            style={{
              padding: '7px 10px',
              borderRadius: '9px',
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: activeSubTab === 'tagihan' ? 800 : 600,
              cursor: 'pointer',
              background: activeSubTab === 'tagihan' ? '#ffffff' : 'transparent',
              color: activeSubTab === 'tagihan' ? '#0f172a' : '#64748b',
              boxShadow: activeSubTab === 'tagihan' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px'
            }}
          >
            <CreditCard size={13} color={activeSubTab === 'tagihan' ? '#0284c7' : '#64748b'} />
            Tagihan
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('riwayat')}
            style={{
              padding: '7px 10px',
              borderRadius: '9px',
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: activeSubTab === 'riwayat' ? 800 : 600,
              cursor: 'pointer',
              background: activeSubTab === 'riwayat' ? '#ffffff' : 'transparent',
              color: activeSubTab === 'riwayat' ? '#0f172a' : '#64748b',
              boxShadow: activeSubTab === 'riwayat' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px'
            }}
          >
            <FileText size={13} color={activeSubTab === 'riwayat' ? '#0284c7' : '#64748b'} />
            Riwayat
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: TAGIHAN AKTIF */}
      {activeSubTab === 'tagihan' && (
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          
          {/* REMINDER PILL JIKA POPUP DITUTUP SEMENTARA */}
          {data?.transaksiPending && !isPendingModalOpen && (() => {
            const isPendingManual = data.transaksiPending.metode_pembayaran === 'Transfer' && !data.transaksiPending.snap_token;
            return (
              <button
                onClick={() => setIsPendingModalOpen(true)}
                style={{
                  width: '100%',
                  background: '#fef3c7',
                  border: '1px solid #fcd34d',
                  color: '#b45309',
                  borderRadius: '14px',
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.78rem'
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Clock size={14} /> {isPendingManual ? '1 Transfer Manual Menunggu Verifikasi' : '1 Transaksi Menunggu Pembayaran'}
                </span>
                <span style={{ fontWeight: 800, color: '#92400e' }}>Buka Pop-up &gt;</span>
              </button>
            );
          })()}

          {/* POPUP MODAL TRANSAKSI PENDING */}
          {isPendingModalOpen && data?.transaksiPending && (() => {
            const isPendingManual = data.transaksiPending.metode_pembayaran === 'Transfer' && !data.transaksiPending.snap_token;
            return (
              <div style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(15, 23, 42, 0.72)',
                backdropFilter: 'blur(5px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 99999,
                padding: '16px'
              }}>
                <div style={{
                  background: '#ffffff',
                  borderRadius: '24px',
                  width: '100%',
                  maxWidth: '390px',
                  maxHeight: '90vh',
                  overflowY: 'auto',
                  boxShadow: '0 25px 50px -12px rgba(0,0,0,0.3)',
                  boxSizing: 'border-box'
                }}>
                  {/* Header Popup */}
                  <div style={{
                    background: 'linear-gradient(135deg, #0f172a, #1e293b)',
                    color: '#fff',
                    padding: '16px 20px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Clock size={18} color="#f59e0b" />
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
                          {isPendingManual ? 'Menunggu Verifikasi Admin' : 'Menunggu Pembayaran'}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontFamily: 'monospace' }}>
                          #{data.transaksiPending.nomor_transaksi}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => setIsPendingModalOpen(false)}
                      style={{
                        background: 'rgba(255,255,255,0.12)',
                        border: 'none',
                        color: '#fff',
                        width: '30px',
                        height: '30px',
                        borderRadius: '50%',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1rem',
                        fontWeight: 700
                      }}
                    >
                      ✕
                    </button>
                  </div>

                  {/* Content Body */}
                  <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div style={{
                      background: '#f8fafc',
                      borderRadius: '16px',
                      padding: '14px',
                      border: '1px solid #e2e8f0',
                      textAlign: 'center'
                    }}>
                      <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700, letterSpacing: '0.5px' }}>
                        {isPendingManual ? 'NOMINAL TRANSFER DILAPORKAN' : 'TOTAL YANG HARUS DIBAYAR'}
                      </div>
                      <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#0284c7', marginTop: '2px' }}>
                        {formatRp(data.transaksiPending.total_bayar)}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#475569', marginTop: '6px', fontWeight: 600 }}>
                        {data.transaksiPending.item_dibayar || 'Tagihan Santri'}
                      </div>
                      {isPendingManual && data.transaksiPending.rekening_tujuan_label && (
                        <div style={{ marginTop: '8px', fontSize: '0.7rem', color: '#0f172a', background: '#eff6ff', border: '1px solid #bfdbfe', padding: '5px 8px', borderRadius: '8px', fontWeight: 700 }}>
                          Tujuan: {data.transaksiPending.rekening_tujuan_label}
                        </div>
                      )}
                      {isPendingManual && data.transaksiPending.nama_pengirim && (
                        <div style={{ marginTop: '4px', fontSize: '0.7rem', color: '#64748b' }}>
                          Pengirim: <strong>{data.transaksiPending.nama_pengirim}</strong>
                        </div>
                      )}
                    </div>

                    {isPendingManual && data.transaksiPending.bukti_transfer && (
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: '6px' }}>
                          Bukti Transfer Terunggah (klik untuk perbesar):
                        </div>
                        <img
                          src={data.transaksiPending.bukti_transfer}
                          alt="Bukti Transfer"
                          onClick={() => setZoomImageUrl(data.transaksiPending.bukti_transfer)}
                          style={{
                            maxHeight: '140px',
                            maxWidth: '100%',
                            borderRadius: '12px',
                            border: '1px solid #cbd5e1',
                            cursor: 'pointer',
                            objectFit: 'contain'
                          }}
                        />
                      </div>
                    )}

                    <div style={{
                      fontSize: '0.74rem',
                      color: isPendingManual ? '#92400e' : '#64748b',
                      background: isPendingManual ? '#fffbeb' : 'transparent',
                      border: isPendingManual ? '1px solid #fde68a' : 'none',
                      padding: isPendingManual ? '10px 12px' : 0,
                      borderRadius: '10px',
                      textAlign: 'center',
                      lineHeight: 1.45
                    }}>
                      {isPendingManual
                        ? 'Bukti transfer Anda sedang diperiksa oleh bendahara pesantren. Tagihan otomatis lunas setelah disetujui.'
                        : 'Transaksi pembayaran ini masih aktif. Anda dapat melanjutkan pembayaran atau membatalkannya untuk memilih metode lain.'}
                    </div>

                    {/* Action Buttons */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {!isPendingManual && (
                        <button
                          type="button"
                          onClick={() => handleLanjutkanBayar(data.transaksiPending)}
                          disabled={processing}
                          style={{
                            width: '100%',
                            background: 'linear-gradient(135deg, #059669, #047857)',
                            color: '#fff',
                            border: 'none',
                            padding: '12px',
                            borderRadius: '12px',
                            fontWeight: 800,
                            fontSize: '0.88rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            boxShadow: '0 4px 12px rgba(5, 150, 105, 0.35)'
                          }}
                        >
                          <CreditCard size={16} /> Lanjutkan Bayar
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleBatalkanTransaksi(data.transaksiPending)}
                        disabled={processing}
                        style={{
                          width: '100%',
                          background: '#fef2f2',
                          color: '#dc2626',
                          border: '1px solid #fecaca',
                          padding: '11px',
                          borderRadius: '12px',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        {isPendingManual ? 'Batalkan / Upload Ulang Bukti' : 'Ganti Metode / Batal'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
          
          {/* SECTION 1: ADMINISTRASI BULANAN (SPP / SYAHRIAH) */}
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #e2e8f0',
            padding: '13px 14px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <div>
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
                  Biaya Makan Bulanan
                </span>
                <div style={{ fontSize: '0.67rem', color: '#64748b' }}>
                  Pilih 1 bulan, beberapa bulan, atau lunasi semua
                </div>
              </div>

              {tagihanBulanan.length > 0 && (
                <button
                  onClick={handleSelectAllBulanan}
                  style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#059669',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '3px 7px',
                    borderRadius: '7px',
                    cursor: 'pointer'
                  }}
                >
                  Pilih Semua
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {tagihanBulanan.map(t => {
                const sisa = parseFloat(t.sisa_tagihan);
                const isLunas = sisa <= 0 || t.status === 'Lunas';
                const isSelected = !!selectedItems[t.id]?.selected;

                // Cek apakah SPP sudah lewat jatuh tempo
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                let isLewatTempo = false;
                if (!isLunas && t.jatuh_tempo) {
                  const jt = new Date(t.jatuh_tempo);
                  if (!isNaN(jt.getTime())) {
                    jt.setHours(0, 0, 0, 0);
                    isLewatTempo = jt < today;
                  }
                }

                // Warna background & border jika lewat jatuh tempo
                let itemBg = isSelected ? '#f0fdf4' : (isLunas ? '#f8fafc' : '#ffffff');
                let itemBorder = isSelected ? '1.5px solid #059669' : '1px solid #e2e8f0';
                if (!isLunas && isLewatTempo) {
                  itemBg = isSelected ? '#fef2f2' : '#fff5f5';
                  itemBorder = isSelected ? '1.5px solid #dc2626' : '1px solid #fca5a5';
                }

                return (
                  <div
                    key={t.id}
                    onClick={() => !isLunas && handleToggleItem(t)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: '11px',
                      border: itemBorder,
                      background: itemBg,
                      cursor: isLunas ? 'default' : 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input
                        type="checkbox"
                        disabled={isLunas}
                        checked={isSelected || isLunas}
                        onChange={() => {}}
                        style={{ width: '16px', height: '16px', accentColor: isLewatTempo ? '#dc2626' : '#059669', cursor: isLunas ? 'default' : 'pointer' }}
                      />
                      <div>
                        <div style={{
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          color: isLunas ? '#94a3b8' : (isLewatTempo ? '#b91c1c' : '#0f172a'),
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}>
                          <span>{String(t.judul_tagihan || '').replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan')}</span>
                          {isLewatTempo && (
                            <span style={{
                              fontSize: '0.58rem',
                              fontWeight: 800,
                              color: '#dc2626',
                              background: '#fee2e2',
                              padding: '1px 5px',
                              borderRadius: '4px',
                              letterSpacing: '0.2px'
                            }}>
                              JATUH TEMPO
                            </span>
                          )}
                        </div>
                        <div style={{
                          fontSize: '0.66rem',
                          color: isLewatTempo ? '#dc2626' : '#64748b',
                          fontWeight: isLewatTempo ? 700 : 500
                        }}>
                          Jatuh Tempo: {t.jatuh_tempo ? new Date(t.jatuh_tempo).toLocaleDateString('id-ID') : '-'}
                          {isLewatTempo && ' (Lewat)'}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{
                        fontSize: '0.82rem',
                        fontWeight: 800,
                        color: isLunas ? '#059669' : (isLewatTempo ? '#b91c1c' : '#0f172a')
                      }}>
                        {formatRp(t.total_tagihan)}
                      </div>
                      <span style={{
                        fontSize: '0.6rem',
                        fontWeight: 800,
                        padding: '1px 5px',
                        borderRadius: '999px',
                        background: isLunas ? '#dcfce7' : (isLewatTempo ? '#fee2e2' : '#fef3c7'),
                        color: isLunas ? '#166534' : (isLewatTempo ? '#b91c1c' : '#b45309'),
                        border: isLewatTempo ? '1px solid #fca5a5' : 'none'
                      }}>
                        {isLunas ? 'LUNAS' : (isLewatTempo ? 'TERTUNGGAK' : 'BELUM BAYAR')}
                      </span>
                    </div>
                  </div>
                );
              })}

              {tagihanBulanan.length === 0 && (
                <div style={{ textAlign: 'center', padding: '16px', color: '#94a3b8', fontSize: '0.74rem' }}>
                  Tidak ada tagihan bulanan tercatat.
                </div>
              )}
            </div>
          </div>

          {/* SECTION 2: BIAYA AWAL MASUK PESANTREN */}
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #e2e8f0',
            padding: '13px 14px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{ marginBottom: '10px' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
                Biaya Awal Masuk Pesantren
              </span>
              <div style={{ fontSize: '0.67rem', color: '#64748b' }}>
                Dapat dicicil per komponen
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {biayaAwalMasuk.map(item => {
                const sisa = parseFloat(item.sisa_tagihan);
                const isLunas = sisa <= 0 || item.status === 'Lunas';
                const isSelected = !!selectedItems[item.id]?.selected;
                const sudahBayar = parseFloat(item.sudah_dibayar || 0);

                return (
                  <div
                    key={item.id}
                    onClick={() => !isLunas && handleToggleItem(item)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '11px',
                      border: isSelected ? '1.5px solid #059669' : '1px solid #e2e8f0',
                      background: isSelected ? '#f0fdf4' : (isLunas ? '#f8fafc' : '#ffffff'),
                      cursor: isLunas ? 'default' : 'pointer'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="checkbox"
                          disabled={isLunas}
                          checked={isSelected || isLunas}
                          onChange={() => {}}
                          style={{ width: '16px', height: '16px', accentColor: '#059669', cursor: isLunas ? 'default' : 'pointer' }}
                        />
                        <div>
                          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: isLunas ? '#94a3b8' : '#0f172a' }}>
                            {cleanJudul(item.judul_tagihan)}
                          </div>
                          <div style={{ fontSize: '0.66rem', color: '#64748b' }}>
                            Total Biaya: {formatRp(item.total_tagihan)}
                          </div>
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: isLunas ? '#059669' : '#dc2626' }}>
                          {isLunas ? 'Lunas' : formatRp(sisa)}
                        </div>
                        <span style={{
                          fontSize: '0.6rem',
                          fontWeight: 800,
                          padding: '1px 5px',
                          borderRadius: '999px',
                          background: isLunas ? '#dcfce7' : (sudahBayar > 0 ? '#fef3c7' : '#fee2e2'),
                          color: isLunas ? '#166534' : (sudahBayar > 0 ? '#92400e' : '#991b1b')
                        }}>
                          {isLunas ? 'LUNAS' : (sudahBayar > 0 ? `TERBAYAR ${formatRp(sudahBayar)}` : 'BELUM BAYAR')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: RIWAYAT PEMBAYARAN & KUITANSI */}
      {activeSubTab === 'riwayat' && (
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {riwayat.map(trx => (
            <div
              key={trx.id}
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                border: '1px solid #e2e8f0',
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  {(trx.tanggal_bayar || trx.created_at) ? new Date(trx.tanggal_bayar || trx.created_at).toLocaleString('id-ID') : '-'}
                </span>
                <span style={{
                  background: trx.status_pembayaran === 'Berhasil' ? '#ecfdf5' : trx.status_pembayaran === 'Ditolak' ? '#fee2e2' : trx.status_pembayaran === 'Batal' ? '#f1f5f9' : '#fef3c7',
                  color: trx.status_pembayaran === 'Berhasil' ? '#059669' : trx.status_pembayaran === 'Ditolak' ? '#dc2626' : trx.status_pembayaran === 'Batal' ? '#64748b' : '#d97706',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: '999px'
                }}>
                  {trx.status_pembayaran === 'Pending' && trx.metode_pembayaran === 'Transfer'
                    ? 'Menunggu Verifikasi'
                    : trx.status_pembayaran}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                    {trx.item_dibayar || trx.keterangan || 'Pembayaran Tagihan'}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#0284c7', fontWeight: 600 }}>
                    {trx.channel_pembayaran || trx.metode_pembayaran}
                  </div>
                  {trx.rekening_tujuan_label && (
                    <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '2px' }}>
                      Tujuan: {trx.rekening_tujuan_label}
                    </div>
                  )}
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: trx.status_pembayaran === 'Ditolak' ? '#dc2626' : '#059669' }}>
                  {formatRp(trx.total_bayar)}
                </div>
              </div>

              {trx.status_pembayaran === 'Ditolak' && trx.alasan_penolakan && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '8px 10px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 600 }}>
                  Alasan Penolakan: {trx.alasan_penolakan}
                </div>
              )}

              {(trx.kuitansi_nomor || trx.bukti_transfer) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: '8px', marginTop: '4px', gap: '8px' }}>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontFamily: 'monospace' }}>
                    {trx.kuitansi_nomor ? `No: ${trx.kuitansi_nomor}` : `#${trx.nomor_transaksi}`}
                  </span>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    {trx.bukti_transfer && (
                      <button
                        type="button"
                        onClick={() => setZoomImageUrl(trx.bukti_transfer)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#7c3aed',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <ImageIcon size={13} /> Lihat Bukti
                      </button>
                    )}
                    {trx.kuitansi_nomor && (
                      <button
                        onClick={() => handleBukaKuitansi(trx.kuitansi_nomor)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#0284c7',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <FileText size={13} /> Lihat Kuitansi
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}

          {riwayat.length === 0 && (
            <div style={{ textAlign: 'center', padding: '36px', color: '#94a3b8', background: '#fff', borderRadius: '16px' }}>
              Belum ada riwayat transaksi pembayaran.
            </div>
          )}
        </div>
      )}

      {/* FLOATING BOTTOM CHECKOUT ACTION BAR */}
      {activeSubTab === 'tagihan' && countSelected > 0 && !data?.transaksiPending && (
        <div style={{
          position: 'fixed',
          bottom: '70px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '100%',
          maxWidth: '430px',
          padding: '10px 16px',
          boxSizing: 'border-box',
          zIndex: 40
        }}>
          <div style={{
            background: '#0f172a',
            color: '#fff',
            borderRadius: '16px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 10px 25px rgba(0,0,0,0.3)',
            border: '1px solid rgba(255,255,255,0.1)'
          }}>
            <div>
              <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                {modePembayaranWali === 'manual'
                  ? `${countSelected} tagihan (Transfer Manual - Tanpa Biaya Admin)`
                  : modePembayaranWali === 'keduanya'
                    ? `${countSelected} tagihan dipilih`
                    : `${countSelected} tagihan (+ Biaya Admin)`}
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#34d399' }}>
                {formatRp(totalSelectedBayar)}
              </div>
            </div>

            <button
              onClick={handleMulaiCheckout}
              disabled={processing}
              style={{
                background: '#059669',
                color: '#fff',
                border: 'none',
                padding: '10px 18px',
                borderRadius: '12px',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 4px 12px rgba(5, 150, 105, 0.4)'
              }}
            >
              <CreditCard size={16} /> Bayar Sekarang
            </button>
          </div>
        </div>
      )}

      {/* MODAL KUITANSI PEMBAYARAN RESMI */}
      {isKuitansiOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.7)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999999,
          padding: '16px'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '24px',
            width: '100%',
            maxWidth: '420px',
            maxHeight: '90vh',
            overflowY: 'auto',
            boxShadow: '0 25px 50px rgba(0,0,0,0.3)',
            position: 'relative',
            boxSizing: 'border-box'
          }}>
            {loadingKuitansi || !kuitansiData ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
                <RotateCw size={24} className="spin" /> Memuat Kuitansi...
              </div>
            ) : (
              <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Kop Kuitansi */}
                <div style={{ textAlign: 'center', borderBottom: '2px dashed #cbd5e1', paddingBottom: '14px' }}>
                  <img src="/logo.png" alt="Logo" style={{ width: '42px', height: '42px', objectFit: 'contain' }} />
                  <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a', marginTop: '4px' }}>
                    PONDOK PESANTREN NURUL WAFA
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    Sistem Pembayaran Digital • Bukti Kuitansi Sah
                  </div>
                </div>

                {/* Badge Status Lunas */}
                <div style={{
                  background: '#ecfdf5',
                  border: '1.5px solid #059669',
                  borderRadius: '12px',
                  padding: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  color: '#059669',
                  fontWeight: 800,
                  fontSize: '0.86rem'
                }}>
                  <CheckCircle size={18} /> PEMBAYARAN BERHASIL (LUNAS)
                </div>

                {/* Info Identitas Santri & Kuitansi */}
                <div style={{ fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>No. Kuitansi:</span>
                    <span style={{ fontWeight: 700, fontFamily: 'monospace', color: '#0284c7' }}>{kuitansiData.transaksi?.kuitansi_nomor}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>Tanggal:</span>
                    <span style={{ fontWeight: 600 }}>{new Date(kuitansiData.transaksi?.tanggal_bayar || kuitansiData.transaksi?.created_at).toLocaleString('id-ID')}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>Nama Santri:</span>
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>{kuitansiData.transaksi?.nama_santri}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>NIS / Asrama:</span>
                    <span style={{ fontWeight: 600 }}>{kuitansiData.transaksi?.nis} • {kuitansiData.transaksi?.nama_asrama || 'Asrama'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748b' }}>Metode Bayar:</span>
                    <span style={{ fontWeight: 700, color: '#059669' }}>{kuitansiData.transaksi?.channel_pembayaran || kuitansiData.transaksi?.metode_pembayaran}</span>
                  </div>
                </div>

                {/* Rincian Item Tagihan yang Dibayar */}
                <div style={{ borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', padding: '10px 0' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', marginBottom: '8px' }}>RINCIAN PEMBAYARAN:</div>
                  {(kuitansiData.items || []).map((it, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '4px' }}>
                      <span style={{ color: '#334155' }}>{it.judul_tagihan}</span>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>{formatRp(it.nominal_alokasi)}</span>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.92rem', fontWeight: 900, color: '#059669', marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #cbd5e1' }}>
                    <span>TOTAL DIBAYAR</span>
                    <span>{formatRp(kuitansiData.transaksi?.total_bayar)}</span>
                  </div>
                </div>

                <div style={{ fontSize: '0.68rem', color: '#94a3b8', textAlign: 'center', lineHeight: 1.4 }}>
                  Kuitansi digital ini diterbitkan secara resmi oleh sistem Ruang Ponpes dan sah tanpa tanda tangan basah.
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => window.print()}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: '10px',
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      color: '#334155',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px'
                    }}
                  >
                    <Printer size={14} /> Cetak
                  </button>
                  <button
                    onClick={() => setIsKuitansiOpen(false)}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: '10px',
                      background: '#059669',
                      border: 'none',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      cursor: 'pointer'
                    }}
                  >
                    Tutup Kuitansi
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL PILIH METODE PEMBAYARAN (SAAT MODE = KEDUANYA) */}
      {isMethodPickerOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            padding: '16px'
          }}
          onClick={() => setIsMethodPickerOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '22px',
              width: '100%',
              maxWidth: '400px',
              overflow: 'hidden',
              boxShadow: '0 25px 50px rgba(0,0,0,0.3)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#fff', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>Pilih Metode Pembayaran</div>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Total tagihan: {formatRp(totalSelectedBayar)}</div>
              </div>
              <button
                type="button"
                onClick={() => setIsMethodPickerOpen(false)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setIsMethodPickerOpen(false);
                  openTransferManualModal();
                }}
                style={{
                  textAlign: 'left',
                  padding: '14px',
                  borderRadius: '14px',
                  border: '1.5px solid #a7f3d0',
                  background: '#ecfdf5',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px'
                }}
              >
                <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: '#059669', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Landmark size={20} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#065f46' }}>Transfer Bank Manual</div>
                  <div style={{ fontSize: '0.72rem', color: '#047857', marginTop: '2px' }}>Gratis biaya admin • Upload bukti transfer untuk dicek bendahara</div>
                </div>
                <ChevronRight size={18} color="#059669" />
              </button>

              {midtransEnabled && (
              <button
                type="button"
                onClick={() => {
                  setIsMethodPickerOpen(false);
                  executeMidtransCheckout();
                }}
                style={{
                  textAlign: 'left',
                  padding: '14px',
                  borderRadius: '14px',
                  border: '1.5px solid #bfdbfe',
                  background: '#eff6ff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px'
                }}
              >
                <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: '#2563eb', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <QrCode size={20} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#1e3a8a' }}>Pembayaran Otomatis (QRIS / VA)</div>
                  <div style={{ fontSize: '0.72rem', color: '#1d4ed8', marginTop: '2px' }}>Terverifikasi instan otomatis (+ biaya layanan gateway)</div>
                </div>
                <ChevronRight size={18} color="#2563eb" />
              </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL TRANSFER BANK MANUAL (MULTI-REKENING + UPLOAD BUKTI) */}
      {isManualModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            padding: '14px'
          }}
          onClick={() => setIsManualModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '22px',
              width: '100%',
              maxWidth: '430px',
              maxHeight: '92vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px rgba(0,0,0,0.35)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ background: 'linear-gradient(135deg, #064e3b 0%, #047857 100%)', color: '#ffffff', padding: '16px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Landmark size={20} />
                <div>
                  <div style={{ fontWeight: 900, fontSize: '0.96rem' }}>Transfer Bank Manual</div>
                  <div style={{ fontSize: '0.7rem', color: '#d1fae5' }}>Pilih rekening tujuan &amp; unggah bukti transfer</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitTransferManual} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div style={{ padding: '16px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', background: '#ffffff' }}>
                {/* Total Nominal Transfer + Copy */}
                <div style={{ background: 'linear-gradient(135deg, #eff6ff 0%, #f0f9ff 100%)', border: '1.5px solid #bfdbfe', borderRadius: '14px', padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase' }}>
                      Total Harus Ditransfer ({countSelected} Tagihan)
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>
                      {formatRp(totalSelectedBayar)}
                    </div>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#059669', marginTop: '2px' }}>
                      Tanpa Biaya Admin (Rp 0)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(Math.round(totalSelectedBayar), 'Nominal transfer')}
                    style={{ background: '#ffffff', border: '1px solid #93c5fd', color: '#1d4ed8', padding: '6px 10px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Copy size={13} /> Salin
                  </button>
                </div>

                {/* Instruksi Pesantren */}
                {transferManualConfig.instruksi_transfer_manual && (
                  <div style={{ fontSize: '0.73rem', color: '#475569', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '9px 11px', lineHeight: 1.45 }}>
                    {transferManualConfig.instruksi_transfer_manual}
                  </div>
                )}

                {/* Pilih Rekening Tujuan (Multi-Rekening) */}
                <div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '6px' }}>
                    1. Pilih Rekening Tujuan Pesantren <span style={{ color: '#ef4444' }}>*</span>
                  </div>
                  {rekeningAktifList.length === 0 ? (
                    <div style={{ padding: '14px', borderRadius: '12px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.76rem', fontWeight: 600 }}>
                      Belum ada rekening tujuan transfer yang diatur oleh admin keuangan. Silakan hubungi bendahara pesantren.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {rekeningAktifList.map((rek) => {
                        const isPicked = String(selectedRekeningId) === String(rek.id);
                        return (
                          <div
                            key={rek.id}
                            onClick={() => setSelectedRekeningId(String(rek.id))}
                            style={{
                              padding: '11px 12px',
                              borderRadius: '12px',
                              border: isPicked ? '2px solid #059669' : '1px solid #cbd5e1',
                              background: isPicked ? '#ecfdf5' : '#ffffff',
                              cursor: 'pointer',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '8px'
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.72rem', fontWeight: 900, background: '#0f172a', color: '#fff', padding: '2px 7px', borderRadius: '5px' }}>
                                  {rek.nama_bank}
                                </span>
                                <span style={{ fontSize: '0.86rem', fontWeight: 800, fontFamily: 'monospace', color: '#0f172a' }}>
                                  {rek.nomor_rekening}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.72rem', color: '#334155', marginTop: '3px', fontWeight: 700 }}>
                                a.n. {rek.atas_nama}
                              </div>
                              {rek.keterangan && (
                                <div style={{ fontSize: '0.66rem', color: '#64748b' }}>{rek.keterangan}</div>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                copyToClipboard(rek.nomor_rekening, `No. Rekening ${rek.nama_bank}`);
                              }}
                              style={{
                                background: '#ffffff',
                                border: '1px solid #cbd5e1',
                                color: '#0284c7',
                                padding: '5px 8px',
                                borderRadius: '8px',
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '3px',
                                flexShrink: 0
                              }}
                            >
                              <Copy size={12} /> Salin
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Nama Pengirim & Catatan */}
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '5px' }}>
                    2. Nama Pemilik Rekening Pengirim
                  </label>
                  <input
                    type="text"
                    value={namaPengirim}
                    onChange={(e) => setNamaPengirim(e.target.value)}
                    placeholder="Contoh: Bpk. Ahmad Fauzi"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Upload Bukti Transfer */}
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '5px' }}>
                    3. Upload Foto / Screenshot Bukti Transfer <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: buktiPreview ? '10px' : '18px 12px',
                      borderRadius: '14px',
                      border: '2px dashed #94a3b8',
                      background: '#f8fafc',
                      cursor: 'pointer',
                      textAlign: 'center',
                      gap: '6px'
                    }}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleSelectBuktiFile}
                      style={{ display: 'none' }}
                    />
                    {compressingImage ? (
                      <div style={{ fontSize: '0.76rem', color: '#0284c7', fontWeight: 700 }}>Memproses foto bukti transfer...</div>
                    ) : buktiPreview ? (
                      <>
                        <img
                          src={buktiPreview}
                          alt="Preview Bukti"
                          style={{ maxHeight: '170px', maxWidth: '100%', borderRadius: '10px', objectFit: 'contain' }}
                        />
                        <span style={{ fontSize: '0.72rem', color: '#059669', fontWeight: 700 }}>
                          Ketuk untuk ganti foto bukti transfer
                        </span>
                      </>
                    ) : (
                      <>
                        <UploadCloud size={28} color="#059669" />
                        <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a' }}>
                          Pilih Foto / Screenshot Resi Transfer
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                          Format JPG / PNG • Pastikan nominal &amp; tanggal transfer terbaca jelas
                        </div>
                      </>
                    )}
                  </label>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '5px' }}>
                    Catatan Tambahan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={catatanWali}
                    onChange={(e) => setCatatanWali(e.target.value)}
                    placeholder="Misal: Transfer dari m-banking BRI pukul 08:30"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ padding: '12px 18px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  disabled={processing}
                  style={{ flex: 1, padding: '11px', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={processing || rekeningAktifList.length === 0 || !buktiPreview}
                  style={{
                    flex: 2,
                    padding: '11px',
                    borderRadius: '12px',
                    border: 'none',
                    background: (processing || rekeningAktifList.length === 0 || !buktiPreview) ? '#94a3b8' : 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    cursor: (processing || rekeningAktifList.length === 0 || !buktiPreview) ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <Send size={15} />
                  <span>{processing ? 'Mengirim Bukti...' : 'Kirim Bukti Pembayaran'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LIGHTBOX ZOOM FOTO BUKTI TRANSFER */}
      {zoomImageUrl && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.88)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
            padding: '16px'
          }}
          onClick={() => setZoomImageUrl('')}
        >
          <div style={{ position: 'relative', maxWidth: '94vw', maxHeight: '88vh' }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomImageUrl('')}
              style={{ position: 'absolute', top: '-12px', right: '-12px', width: '34px', height: '34px', borderRadius: '50%', background: '#ef4444', color: '#fff', border: '2px solid #fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={18} />
            </button>
            <img
              src={zoomImageUrl}
              alt="Bukti Transfer"
              style={{ maxWidth: '100%', maxHeight: '85vh', borderRadius: '14px', boxShadow: '0 20px 50px rgba(0,0,0,0.5)' }}
            />
          </div>
        </div>
      )}

    </div>
  );
}

