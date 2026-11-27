import QRCode from 'qrcode';
import { siteUrl } from '@/lib/site';
import { LogoMark } from '@/components/Logo';
import { SampleTag } from '@/components/ProductShowcase';

const STAR = 'M12 2.8l2.8 5.7 6.3.9-4.6 4.5 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.4l6.3-.9L12 2.8z';
const STEPS = [
  ['Scan the QR code', 'A customer points their phone camera at your card. Your RateMe review form opens: no app, no account.'],
  ['Rate and comment', 'They pick 1 to 5 stars and add a few words about what happened and roughly when.'],
  ['Confirm and publish', 'They confirm by email. After automated checks, the review goes live on your profile.'],
] as const;

function Star({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden="true"><path d={STAR} /></svg>;
}

/**
 * Scroll-pinned story: the phone on the right plays each step as the visitor scrolls (progress comes from WowEffects).
 * The phone is illustration only and uses the same sample content as the product previews, labelled as such.
 */
export async function ScanStory() {
  const qr = await QRCode.toString(`${siteUrl()}/for-business`, { type: 'svg', margin: 0, errorCorrectionLevel: 'Q', color: { dark: '#16211BFF', light: '#FFFFFF00' } });
  return (
    <section className="story" data-story="3" data-step="0" aria-labelledby="flow">
      <div className="story-sticky">
        <div className="container-x story-grid">
          <div className="story-copy">
            <h2 id="flow" className="story-h">From scan to published in three steps</h2>
            <div className="story-pips" aria-hidden="true">
              {[0, 1, 2].map((i) => <span key={i} style={{ '--i': i } as React.CSSProperties}><i /></span>)}
            </div>
            <ol className="story-steps">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="story-step" data-n={i}>
                  <span className="story-no" aria-hidden="true">Step {i + 1}</span>
                  <p className="story-t">{t}</p>
                  <p className="story-d">{d}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="story-phone">
            <div className="phone" aria-hidden="true">
              <i className="phone-notch" />
              {/* 1. Camera finds the counter card */}
              <div className="ph-screen s0">
                <div className="cam">
                  <div className="cam-card">
                    <p className="cam-brand"><LogoMark size={18} /><span>RateMe<b>.ie</b></span></p>
                    <p className="cam-q">How did we do?</p>
                    <div className="cam-qr" dangerouslySetInnerHTML={{ __html: qr }} />
                  </div>
                  <div className="cam-frame"><i /><i /><i /><i /></div>
                  <div className="cam-beam" />
                  <p className="cam-hint">Point your camera at the code</p>
                </div>
              </div>
              {/* 2. Rate */}
              <div className="ph-screen s1">
                <div className="rt">
                  <p className="rt-brand"><LogoMark size={18} /><span>RateMe<b>.ie</b></span></p>
                  <p className="rt-q">How did we do?</p>
                  <p className="rt-biz">Sample Plumbing &amp; Heating</p>
                  <div className="rt-stars">{[1, 2, 3, 4, 5].map((n) => <Star key={n} style={{ '--i': n } as React.CSSProperties} />)}</div>
                  <div className="rt-chips"><span>Boiler repair</span><span>This month</span></div>
                  <div className="rt-lines"><i /><i /><i /></div>
                  <span className="rt-btn">Continue</span>
                </div>
              </div>
              {/* 3. Confirm, then it appears on the profile */}
              <div className="ph-screen s2">
                <div className="cf">
                  <div className="cf-mail">
                    <p className="cf-from">RateMe.ie</p>
                    <p className="cf-sub">Confirm your review</p>
                    <span className="cf-btn"><span>Confirm</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2 8.8-9.4" /></svg></span>
                  </div>
                  <div className="cf-review">
                    <div className="cf-top"><span className="cf-av">SP</span><span><b>Sample Plumbing</b><em>Ballincollig, Co. Cork</em></span></div>
                    <div className="cf-stars">{[1, 2, 3, 4, 5].map((n) => <Star key={n} />)}</div>
                    <p className="cf-title">Boiler fixed the same day</p>
                    <div className="cf-lines"><i /><i /></div>
                    <span className="cf-pub">Published</span>
                  </div>
                  <div className="cf-burst">{Array.from({ length: 14 }, (_, i) => <Star key={i} style={{ '--a': `${i * (360 / 14)}deg`, '--k': 3 + (i % 3) } as React.CSSProperties} />)}</div>
                </div>
              </div>
            </div>
            <div className="story-tag"><SampleTag>Illustration uses sample data</SampleTag></div>
          </div>
        </div>
      </div>
    </section>
  );
}
