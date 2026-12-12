import React, { useState, useEffect } from 'react';
import AdminLayout from './components/AdminLayout';
import MobileLayout from './components/MobileLayout';
import MobileKeuanganLayout from './components/MobileKeuanganLayout';
import PortalWaliSantri from './views/wali/PortalWaliSantri';
import OwnerDashboardView from './views/owner/OwnerDashboardView';
import PengajarDashboardView from './views/pengajar/PengajarDashboardView';
import SplashScreen from './components/SplashScreen';
import PWAInstallModal from './components/PWAInstallModal';
import MaintenanceScreen from './components/MaintenanceScreen';
import axios from 'axios';

export default function App() {
  const [showSplash, setShowSplash] = useState(() => {
    try {
      if (
        sessionStorage.getItem('nwf_splash_shown') === '1' ||
        localStorage.getItem('nwf_splash_shown') === '1' ||
        localStorage.getItem('mobile_session') ||
        localStorage.getItem('desktop_session') ||
        sessionStorage.getItem('desktop_session')
      ) {
        sessionStorage.setItem('nwf_splash_shown', '1');
        localStorage.setItem('nwf_splash_shown', '1');
        return false;
      }
    } catch (e) {}
    return true;
  });

  const getMode = () => {
    const hostname = window.location.hostname.toLowerCase();
    const hash = window.location.hash;
    const pathname = window.location.pathname;

    // Domain khusus Mobile: mnurulwafa.ruangtech.com / app.nurulwafa.com / mpesantren
    const isMobileDomain = 
      hostname === 'app.nurulwafa.com' ||
      hostname.startsWith('app.nurulwafa.') ||
      hostname === 'mnurulwafa.ruangtech.com' ||
      hostname === 'm.nurulwafa.ruangtech.com' ||
      hostname.startsWith('mnurulwafa.') ||
      hostname.startsWith('m.') ||
      hostname === 'mpesantren.aspartech.com' ||
      hostname.startsWith('mpesantren.') ||
      hostname.includes('mpesantren');

    let rDesk = '';
    let rMob = '';
    let desktopSess = {};
    let mobileSess = {};

    try {
      desktopSess = JSON.parse(localStorage.getItem('desktop_session') || sessionStorage.getItem('desktop_session') || '{}');
      mobileSess = JSON.parse(localStorage.getItem('mobile_session') || '{}');
      rDesk = String(desktopSess.role || desktopSess.userType || desktopSess.username || '').toLowerCase();
      rMob = String(mobileSess.role || mobileSess.userType || mobileSess.username || '').toLowerCase();
    } catch (e) {}

    // 1. Cek apakah user sedang login sebagai Owner / URL mengarah ke portal owner
    if (
      rDesk.includes('owner') || 
      rMob.includes('owner') || 
      hash.startsWith('#owner') || 
      hash.includes('owner') ||
      pathname.startsWith('/owner')
    ) {
      return 'owner';
    }

    // 2. Cek apakah user sedang login sebagai Wali Santri / URL mengarah ke portal wali
    if (
      rDesk === 'wali' || 
      rDesk === 'wali santri' || 
      rMob === 'wali' || 
      rMob === 'wali santri' || 
      hash.startsWith('#wali') || 
      pathname.startsWith('/wali')
    ) {
      return 'wali';
    }

    // 3. Cek apakah user sedang login sebagai Ustadz/Pengajar / URL mengarah ke portal pengajar
    if (
      rDesk.includes('ustadz') ||
      rDesk.includes('asatidz') ||
      rDesk.includes('pengajar') ||
      rMob.includes('ustadz') ||
      rMob.includes('asatidz') ||
      rMob.includes('pengajar') ||
      hash.startsWith('#pengajar') ||
      hash.startsWith('#ustadz') ||
      pathname.startsWith('/pengajar') ||
      pathname.startsWith('/ustadz')
    ) {
      return 'pengajar';
    }

    // 4. Cek apakah user adalah Akun Bendahara / Keuangan di perangkat mobile
    const isBendahara = rMob.includes('bendahara') || rMob.includes('keuangan') || rDesk.includes('bendahara') || rDesk.includes('keuangan');
    if (isBendahara && (isMobileDomain || hash.startsWith('#mobile') || pathname.startsWith('/mobile') || !hash || hash === '#')) {
      return 'keuangan-mobile';
    }

    if (hash.startsWith('#pengajar') || hash.startsWith('#ustadz') || pathname.startsWith('/pengajar') || pathname.startsWith('/ustadz')) {
      return 'pengajar';
    }

    if (isMobileDomain || hash.startsWith('#mobile') || pathname.startsWith('/mobile')) {
      return 'mobile';
    }
    return 'admin';
  };

  const [mode, setMode] = useState(getMode);
  const [maintenanceStatus, setMaintenanceStatus] = useState(null);

  const fetchMaintenanceStatus = async () => {
    try {
      const res = await axios.get('/api/maintenance/status');
      if (res.data?.success && res.data.data) {
        setMaintenanceStatus(res.data.data);
      }
    } catch (e) {}
  };

  useEffect(() => {
    fetchMaintenanceStatus();
    const interval = setInterval(fetchMaintenanceStatus, 25000); // Polling status pemeliharaan tiap 25 detik
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleLocationChange = () => {
      fetchMaintenanceStatus();
      const currentMode = getMode();
      setMode(currentMode);
      if (currentMode === 'owner') {
        document.title = 'NWF Executive - Owner Portal';
      } else if (currentMode === 'pengajar') {
        document.title = 'NWF Asatidz - Portal Pengajar';
      } else if (currentMode === 'mobile' || currentMode === 'wali' || currentMode === 'keuangan-mobile') {
        document.title = 'NWF Mobile';
      } else {
        document.title = 'NWF Pesantren';
      }
    };

    handleLocationChange();
    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  return (
    <>
      {showSplash && (
        <SplashScreen
          onFinish={() => {
            try {
              sessionStorage.setItem('nwf_splash_shown', '1');
              localStorage.setItem('nwf_splash_shown', '1');
            } catch (e) {}
            setShowSplash(false);
          }}
        />
      )}
      <PWAInstallModal />
      {mode === 'owner' ? (
        <OwnerDashboardView 
          onLogout={() => { 
            localStorage.removeItem('desktop_session');
            localStorage.removeItem('mobile_session');
            localStorage.removeItem('token');
            sessionStorage.clear();
            window.location.hash = '#login'; 
            window.location.reload(); 
          }} 
        />
      ) : mode === 'pengajar' ? (
        maintenanceStatus?.pengajar?.is_maintenance ? (
          <MaintenanceScreen 
            roleKey="pengajar"
            roleName="Ustadz / Pengajar"
            message={maintenanceStatus.pengajar.message}
            estimatedTime={maintenanceStatus.pengajar.estimated_time}
            onRefresh={fetchMaintenanceStatus}
            onLogout={() => {
              localStorage.removeItem('desktop_session');
              localStorage.removeItem('mobile_session');
              localStorage.removeItem('token');
              sessionStorage.clear();
              window.location.hash = '#login';
              window.location.reload();
            }}
          />
        ) : (
          <PengajarDashboardView
            onLogout={() => {
              localStorage.removeItem('desktop_session');
              localStorage.removeItem('mobile_session');
              localStorage.removeItem('token');
              sessionStorage.clear();
              window.location.hash = '#login';
              window.location.reload();
            }}
          />
        )
      ) : mode === 'wali' ? (
        (() => {
          let currentWaliSantriId = 0;
          try {
            const sess = JSON.parse(
              localStorage.getItem('mobile_session') ||
                localStorage.getItem('desktop_session') ||
                sessionStorage.getItem('desktop_session') ||
                '{}'
            );
            currentWaliSantriId = Number(sess.santri_id || sess.id || 0);
          } catch (e) {}
          const allowedIds = Array.isArray(maintenanceStatus?.wali?.allowed_santri_id_list)
            ? maintenanceStatus.wali.allowed_santri_id_list.map(Number)
            : [];
          const isWaliAllowedDuringMaintenance = currentWaliSantriId > 0 && allowedIds.includes(currentWaliSantriId);
          return maintenanceStatus?.wali?.is_maintenance && !isWaliAllowedDuringMaintenance;
        })() ? (
          <MaintenanceScreen 
            roleKey="wali"
            roleName="Orang Tua / Wali Santri"
            message={maintenanceStatus.wali.message}
            estimatedTime={maintenanceStatus.wali.estimated_time}
            onRefresh={fetchMaintenanceStatus}
            onLogout={() => {
              localStorage.removeItem('desktop_session');
              localStorage.removeItem('mobile_session');
              localStorage.removeItem('token');
              sessionStorage.clear();
              window.location.hash = '#login';
              setMode(getMode());
            }}
          />
        ) : (
          <PortalWaliSantri onLogout={() => { window.location.hash = '#login'; setMode(getMode()); }} />
        )
      ) : mode === 'keuangan-mobile' ? (
        maintenanceStatus?.keuangan?.is_maintenance ? (
          <MaintenanceScreen 
            roleKey="keuangan"
            roleName="Keuangan & Bendahara"
            message={maintenanceStatus.keuangan.message}
            estimatedTime={maintenanceStatus.keuangan.estimated_time}
            onRefresh={fetchMaintenanceStatus}
            onLogout={() => {
              localStorage.removeItem('desktop_session');
              localStorage.removeItem('mobile_session');
              localStorage.removeItem('token');
              sessionStorage.clear();
              window.location.hash = '#login';
              window.location.reload();
            }}
          />
        ) : (
          <MobileKeuanganLayout />
        )
      ) : mode === 'mobile' ? (
        <MobileLayout />
      ) : (
        <AdminLayout />
      )}
    </>
  );
}
