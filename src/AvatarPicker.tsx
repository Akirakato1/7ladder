import { useRef } from 'react'
import { Camera } from 'lucide-react'
import { AVATARS, MAX_AVATAR_BYTES, type Preset } from '../shared/avatar'
import { Avatar } from './Avatar'
import { t } from './i18n'

// Decode and center-crop locally. Only the small, single-frame JPEG is sent
// with the join request. The original and its metadata stay on this device.
async function thumbnail(file: File) {
  if (!/^image\/(jpeg|png|webp|gif|avif|heic|heif)$/i.test(file.type) || file.size > 24 * 1024 * 1024) {
    throw new Error('Choose a photo under 24 MB.')
  }
  const url = URL.createObjectURL(file)
  try {
    const photo = new Image()
    photo.src = url
    await photo.decode()
    const side = Math.min(photo.naturalWidth, photo.naturalHeight)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    for (const size of [160, 128, 96]) {
      canvas.width = canvas.height = size
      ctx.fillStyle = '#fff5db'
      ctx.fillRect(0, 0, size, size)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(photo, (photo.naturalWidth - side)/2, (photo.naturalHeight - side)/2, side, side, 0, 0, size, size)
      const data = canvas.toDataURL('image/jpeg', .8)
      if (data.startsWith('data:image/jpeg;base64,') && data.length - 23 <= 4 * (MAX_AVATAR_BYTES / 3)) return data
    }
  } finally { URL.revokeObjectURL(url) }
  throw new Error('Try a smaller photo.')
}

interface PickerProps {
  value: string
  change: (avatar: string) => void
  busy: boolean
  setBusy: (loading: boolean) => void
  setError: (error: string) => void
}

export function AvatarPicker({ value, change, busy, setBusy, setError }: PickerProps) {
  const input = useRef<HTMLInputElement>(null)
  const custom = value.startsWith('data:')
  const uploadLabel = t('Upload photo', '写真をアップロード', '上传照片')
  const avatarNames: Record<Preset, string> = {
    grey: t('Gray cat', 'グレーの猫', '灰猫'),
    mocha: t('Mocha', 'モカ', '摩卡'),
    pomeranian: t('White Pomeranian', '白いポメラニアン', '白色博美犬'),
    poodle: t('Black poodle', '黒いプードル', '黑色贵宾犬'),
    snake: t('Snake', 'ヘビ', '小蛇'),
    tiger: t('Tiger', 'トラ', '老虎'),
    rabbit: t('Rabbit', 'ウサギ', '兔子'),
    panda: t('Panda', 'パンダ', '熊猫'),
  }
  async function upload(file?: File) {
    if (!file) return
    setError('')
    setBusy(true)
    try {
      change(await thumbnail(file))
    } catch {
      setError('Choose a readable photo under 24 MB. Try JPEG or PNG.')
    } finally {
      setBusy(false)
    }
  }
  return <div className="picker" role="group" aria-label={t('Choose your avatar', 'アバターを選択', '选择头像')}>
    <div className="picker-title">{t('Avatar', 'アバター', '头像')}
      <span>{busy ? t('Preparing…', '準備中…', '处理中…') : custom ? t('Your photo', '自分の写真', '你的照片') : avatarNames[value as Preset]}</span>
      <button type="button" className="upload" disabled={busy} aria-pressed={custom} aria-label={uploadLabel} title={uploadLabel}
        onClick={() => input.current?.click()}>{custom ? <Avatar avatar={value}/> : <Camera/>}</button>
    </div>
    <div className="picker-grid">
      {AVATARS.map(id => <button type="button" disabled={busy} aria-pressed={value === id}
        key={id} title={avatarNames[id]} aria-label={avatarNames[id]} onClick={() => { setError(''); change(id) }}>
        <Avatar avatar={id} mood={value === id ? 'play' : 'idle'}/>
      </button>)}
    </div>
    <input hidden type="file" aria-label={t('Avatar photo', 'アバター用の写真', '头像照片')} accept="image/*" ref={input} onChange={event => {
      void upload(event.currentTarget.files?.[0])
      event.currentTarget.value = ''
    }}/>
    {custom && <p className="photo-note">{t('Everyone with the room link can see this photo.',
      'ルームのリンクを知っている人は誰でもこの写真を見られます。',
      '持有房间链接的人都能看到这张照片。')}</p>}
  </div>
}
