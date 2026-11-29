import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ErrorState, Icon, Skeleton, useToast, type IconName } from '../../components/ui';
import { copyText } from '../../services/files';
import { rpcCall } from '../../services/api/rpc';
import { useEnvironment } from '../../services/environment/EnvironmentContext';
import { useI18n } from '../../services/i18n';
import { usePosts, useReactions } from '../community/store';
import { Highlight, PostGrid, ProfileLayout } from '../social/ProfileLayout';
import styles from '../social/Social.module.css';
import { imageFileToAvatar } from './avatar';
import { CustomizeSheet, type Look } from './CustomizeSheet';
import { styleBackground } from './profileStyle';
import { EditProfileDialog, type EditFocus } from './EditProfileDialog';
import { FinishProfile } from './FinishProfile';
import { checklist, initials, linkHost, personalFields, type ChecklistId } from './profileModel';
import { AboutTab, ActivityTab, LearningTab, PrivacyTab } from './tabs';
import { useProfile, useProfileStats } from './useProfile';

type TabId = 'posts' | 'videos' | 'saved' | 'study';
const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'posts', label: 'Kiriman', icon: 'grid' },
  { id: 'videos', label: 'Video', icon: 'play' },
  { id: 'saved', label: 'Tersimpan', icon: 'bookmark' },
  { id: 'study', label: 'Belajar', icon: 'graduation' },
];

interface Subject {
  id: number;
  name: string;
}

/**
 * Your profile, laid out like a social app with learning in it: your posts, saved posts and study
 * record, and your subjects as highlights. Every number is yours. Nobody can follow anyone until
 * there is a community server, so followers read zero rather than a made-up count.
 */
export function ProfileView() {
  const { t } = useI18n();
  const toast = useToast();
  const { environment, info } = useEnvironment();
  const { profile, extras, loading, error, reload, save } = useProfile();
  const stats = useProfileStats();
  const { posts } = usePosts();
  const { reactions } = useReactions();

  const [tab, setTab] = useState<TabId>('posts');
  const [editFocus, setEditFocus] = useState<EditFocus | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const photo = useRef<HTMLInputElement>(null);
  /** What is being tried in the editor; null while it is closed. */
  const [draft, setDraft] = useState<Look | null>(null);
  const [saving, setSaving] = useState(false);
  const look = draft?.style ?? extras.style;
  const cover = draft ? draft.cover : extras.cover;

  // The chosen background fills the whole page area, and is put back when you leave.
  const background = styleBackground(look);
  useEffect(() => {
    const main = document.getElementById('view');
    if (!main || !background) return;
    main.style.background = background;
    return () => {
      main.style.background = '';
    };
  }, [background]);

  useEffect(() => {
    let alive = true;
    rpcCall<{ subjects?: Subject[] }>('list_subjects')
      .then((r) => alive && setSubjects(Array.isArray(r?.subjects) ? r.subjects : []))
      .catch(() => undefined); // highlights are extra; the profile works without them
    return () => {
      alive = false;
    };
  }, []);

  const own = useMemo(() => personalFields(profile), [profile]);
  const displayName = own.name || t('Pelajar');
  const steps = useMemo(() => checklist(profile, extras, environment !== null), [profile, extras, environment]);
  const canEdit = profile !== null;
  const mine = posts.filter((p) => p.author === 'you');
  const saved = posts.filter((p) => reactions.saved.includes(p.id));
  const bio = (profile?.bio ?? '').trim();

  const changePhoto = useCallback(
    async (file: File) => {
      setPhotoBusy(true);
      try {
        const avatar = await imageFileToAvatar(file);
        await save({ extras: { ...extras, avatar } });
        toast.success(t('Foto profil diperbarui'));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('Gagal menyimpan profil.'));
      } finally {
        setPhotoBusy(false);
      }
    },
    [extras, save, toast, t],
  );

  const share = async () => {
    const text = extras.handle ? `Stuby @${extras.handle}` : `Stuby · ${displayName}`;
    if (await copyText(text)) toast.success(t('Disalin. Orang lain belum bisa membuka profilmu.'));
    else toast.error(t('Tidak bisa menyalin tautan.'));
  };

  const customize = () => {
    setDraft({ style: extras.style, cover: extras.cover });
    document.getElementById('view')?.scrollTo?.({ top: 0 });
  };

  const saveLook = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      await save({ extras: { ...extras, style: draft.style, cover: draft.cover } });
      setDraft(null);
      toast.success(t('Profilmu diperbarui'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Gagal menyimpan profil.'));
    } finally {
      setSaving(false);
    }
  };

  const shows = (id: string) => !(look.hidden as string[]).includes(id);
  const stat = [
    { id: 'stat:posts', value: mine.length, label: t('kiriman') },
    { id: 'stat:followers', value: 0, label: t('pengikut') },
    { id: 'stat:following', value: reactions.following.length, label: t('mengikuti') },
    { id: 'stat:streak', value: stats.model?.streakCount ?? '–', label: t('hari beruntun') },
    { id: 'stat:quizzes', value: stats.model?.attempts ?? '–', label: t('kuis selesai') },
  ].filter((s) => shows(s.id));

  const onFinish = (id: ChecklistId) => {
    if (id === 'level') setTab('study');
    else setEditFocus(id);
  };

  if (loading && !profile) {
    return (
      <div className={styles.profile} aria-busy="true" aria-label={t('Memuat profil')}>
        <Skeleton height="120px" borderRadius="24px" />
        <Skeleton width="60%" height="40px" />
        <Skeleton height="72px" borderRadius="16px" />
        <Skeleton height="200px" borderRadius="16px" />
      </div>
    );
  }

  const photoLabel = extras.avatar ? t('Ganti foto profil') : t('Tambah foto profil');

  return (
    <>
      {error && !profile && (
        <ErrorState
          title={error.auth ? t('Profil belum bisa dimuat') : t('Gagal memuat profil')}
          message={error.auth ? t('Profil memakai API v1 yang membutuhkan identitas pengguna. Sesi ini belum dikenali oleh API tersebut. Fitur lain tetap berfungsi.') : error.message}
          onRetry={() => void reload()}
        />
      )}

      <ProfileLayout
        name={displayName}
        avatar={
          <>
            <button type="button" className={styles.note} onClick={() => setEditFocus('name')} disabled={!canEdit}>
              {extras.headline || t('Catatan…')}
            </button>
            <button type="button" className={styles.avatar} onClick={() => photo.current?.click()} disabled={!canEdit || photoBusy} aria-label={photoLabel} title={photoLabel}>
              {extras.avatar ? <img src={extras.avatar} alt="" draggable={false} /> : <span aria-hidden="true">{initials(displayName)}</span>}
            </button>
            <span className={styles.camera} aria-hidden="true">
              <Icon name={photoBusy ? 'refresh' : 'plus'} size={14} />
            </span>
            <input
              ref={photo}
              type="file"
              accept="image/*"
              hidden
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ''; // picking the same file again must fire a change
                if (file) void changePhoto(file);
              }}
            />
          </>
        }
        look={look}
        cover={cover}
        stats={stat}
        about={
          <>
            {extras.handle && <p className={styles.handle}>@{extras.handle}</p>}
            {bio && <p>{bio}</p>}
            {(own.major || info) && <p className={styles.handle}>{[own.major, info ? t(info.short) : null, extras.location].filter(Boolean).join(' · ')}</p>}
            {extras.links.length > 0 && (
              <ul className={styles.links} aria-label={t('Tautan')}>
                {extras.links.map((l) => (
                  <li key={l.url}>
                    <a href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" title={linkHost(l.url)}>
                      <Icon name="link" size={14} />
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {canEdit && extras.links.length === 0 && (
              <button type="button" className={styles.chip} onClick={() => setEditFocus('links')}>
                <Icon name="plus" size={16} />
                {t('Tambah tautan')}
              </button>
            )}
          </>
        }
        actions={
          <>
            <button type="button" className={styles.action} onClick={() => setEditFocus('name')} disabled={!canEdit}>
              {t('Edit profil')}
            </button>
            <button type="button" className={`${styles.action} ${styles.main}`} onClick={customize} disabled={!canEdit}>
              {t('Hias profil')}
            </button>
            <button type="button" className={`${styles.action} ${styles.narrow}`} onClick={() => void share()} aria-label={t('Bagikan profil')} title={t('Bagikan profil')}>
              <Icon name="send" size={18} />
            </button>
            <Link to="/pengaturan" className={`${styles.action} ${styles.narrow}`} aria-label={t('Pengaturan')} title={t('Pengaturan')}>
              <Icon name="settings" size={18} />
            </Link>
          </>
        }
        highlights={
          <>
            {shows('hl:new') && (
              <Highlight label={t('Baru')} to="/materi" plain>
                <Icon name="plus" size={28} />
              </Highlight>
            )}
            {shows('hl:streak') && stats.model && (
              <Highlight label={t('hari beruntun')} to="/progres">
                {stats.model.streakCount}
              </Highlight>
            )}
            {shows('hl:subjects') && subjects.map((s) => (
              <Highlight key={s.id} label={s.name} to={`/materi/semua?s=${s.id}`}>
                {initials(s.name)}
              </Highlight>
            ))}
          </>
        }
        tabs={TABS.map((x) => ({ ...x, label: t(x.label) }))}
        tab={tab}
        onTab={(id) => setTab(id as TabId)}
        footer={canEdit && !draft ? <FinishProfile steps={steps} onPick={onFinish} /> : null}
      >
        {tab === 'posts' && (
          <PostGrid
            posts={mine}
            empty={
              <>
                <h2>{t('Bagikan foto atau video pertamamu')}</h2>
                <p>{t('Untuk sekarang kirimanmu hanya tersimpan di perangkat ini.')}</p>
                <Link to="/komunitas" className={`${styles.action} ${styles.main}`}>
                  {t('Unggah')}
                </Link>
              </>
            }
          />
        )}
        {tab === 'videos' && <PostGrid posts={mine.filter((p) => p.video)} empty={<p>{t('Belum ada video.')}</p>} />}
        {tab === 'saved' && <PostGrid posts={saved} empty={<p>{t('Kiriman yang kamu simpan muncul di sini. Hanya kamu yang melihatnya.')}</p>} />}
        {tab === 'study' && (
          <div className={styles.study}>
            <LearningTab />
            <ActivityTab stats={stats} />
            <AboutTab profile={profile} level={info ? t(info.short) : null} field={own.major} year={own.year} onEdit={() => setEditFocus('name')} />
            <PrivacyTab />
          </div>
        )}
      </ProfileLayout>

      {/* Room to scroll the profile above the editor. */}
      {draft && <div aria-hidden="true" style={{ height: '56vh' }} />}
      {draft && <CustomizeSheet value={draft} saving={saving} onChange={setDraft} onSave={() => void saveLook()} onClose={() => setDraft(null)} />}

      {profile && <EditProfileDialog open={editFocus !== null} onClose={() => setEditFocus(null)} profile={profile} extras={extras} focus={editFocus ?? 'name'} save={save} />}
    </>
  );
}
