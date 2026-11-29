import React from 'react';
import { Link } from 'react-router';
import { Logo } from '../../components/brand/Logo';
import { Icon, type IconName } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { tr } from '../../services/i18n';
import styles from './Platform.module.css';

/*
 * Destinations in the design that have NO working service behind them yet. Each page uses the design's
 * empty state, says so plainly, and keeps the list of what the server must provide one tap away.
 * None of them renders sample posts, messages or notifications.
 */

function NotOpen({
  title,
  subtitle,
  heading,
  text,
  action,
  requirements,
}: {
  title: string;
  subtitle: string;
  heading: string;
  text: string;
  action: { to: string; label: string; icon: IconName };
  requirements: string[];
}) {
  return (
    <div>
      <header className={kit.head}>
        <div>
          <h1 className={kit.headTitle}>{title}</h1>
          <p className={kit.headSub}>{subtitle}</p>
        </div>
      </header>
      <section className={kit.hollow}>
        <Logo variant="mark" tile size={96} />
        <h2>{heading}</h2>
        <p>{text}</p>
        <div className={kit.headActions}>
          <Link to={action.to} className={`${kit.btn} ${kit.primary}`}>
            <Icon name={action.icon} size={18} />
            {action.label}
          </Link>
        </div>
        <details className={styles.needs}>
          <summary>{tr('Yang dibutuhkan sebelum fitur ini aktif')}</summary>
          <ul>
            {requirements.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      </section>
    </div>
  );
}

export function CommunityView() {
  return (
    <NotOpen
      title={tr('Komunitas')}
      subtitle={tr('Belajar bersama orang yang sedang membahas halaman yang sama.')}
      heading={tr('Komunitas belum dibuka')}
      text={tr('Komunitas melibatkan pengguna lain, jadi baru boleh dibuka setelah keamanan dan moderasinya benar-benar berjalan di server. Tidak ada kiriman contoh yang ditampilkan di sini.')}
      action={{ to: '/bantuan', label: tr('Baca pusat bantuan & keamanan'), icon: 'shield' }}
      requirements={[
        tr('Layanan postingan, komentar, reaksi, ikuti, dan feed dengan paginasi (kursor)'),
        tr('Otorisasi sisi server untuk profil, postingan, grup, dan berkas: aturan visibilitas ditegakkan server'),
        tr('Pelaporan, pemblokiran, antrean moderasi, eskalasi, dan banding yang dijalankan secara operasional'),
        tr('Batas laju, pencegahan spam, dan idempotensi untuk aksi sosial'),
        tr('Perlindungan khusus akun anak dan remaja: batasan pesan, konten, dan persetujuan wali sesuai hukum wilayah peluncuran'),
        tr('Unggah media tervalidasi (tipe, tanda tangan berkas, ukuran, durasi) dengan akses berizin'),
      ]}
    />
  );
}

export function MessagesView() {
  return (
    <NotOpen
      title={tr('Pesan')}
      subtitle={tr('Percakapan pribadi dan grup belajar.')}
      heading={tr('Pesan belum tersedia')}
      text={tr('Pesan langsung membutuhkan layanan percakapan, aturan permintaan pesan, dan perlindungan bagi pengguna di bawah umur. Belum ada yang berjalan, jadi tidak ada kotak masuk tiruan.')}
      action={{ to: '/', label: tr('Kembali ke beranda'), icon: 'home' }}
      requirements={[
        tr('Layanan percakapan satu-satu dan grup dengan status kirim yang bisa dipercaya'),
        tr('Permintaan pesan dari orang yang belum dikenal, serta blokir, bisukan, dan laporkan'),
        tr('Pencegahan pengiriman ganda saat coba ulang atau sambung ulang'),
        tr('Aturan komunikasi yang ditinjau untuk akun anak dan remaja sebelum pesan diaktifkan'),
        tr('Transport waktu nyata atau polling cadangan, dengan kebijakan retensi dan penghapusan'),
      ]}
    />
  );
}

export function NotificationsView() {
  return (
    <NotOpen
      title={tr('Notifikasi')}
      subtitle={tr('Pengingat belajar, tenggat peluang, dan aktivitas.')}
      heading={tr('Notifikasi belum tersedia')}
      text={tr('Belum ada layanan notifikasi, dan aplikasi ini belum meminta izin notifikasi perangkat. Pengingat tenggat peluang yang kamu simpan bisa dilihat langsung di halaman Beasiswa & Peluang.')}
      action={{ to: '/peluang', label: tr('Lihat tenggat peluang'), icon: 'calendar' }}
      requirements={[
        tr('Layanan notifikasi dengan preferensi per kategori, jam tenang, dan ringkasan'),
        tr('Pengiriman push/email hanya setelah izin pengguna dan infrastruktur siap'),
        tr('Isi pesan sensitif tidak tampil di layar kunci secara bawaan'),
        tr('Setiap notifikasi mengarah ke tujuan yang tepat (deep link)'),
      ]}
    />
  );
}
