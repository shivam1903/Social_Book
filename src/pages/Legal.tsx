import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** Shown on both pages. Change it whenever either page changes. */
export const LEGAL_UPDATED = '12 December 2026'
export const SUPPORT_EMAIL = 'shivam234agrawal@gmail.com'

const mail = (
  <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-brand-700 underline underline-offset-2">
    {SUPPORT_EMAIL}
  </a>
)

function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <Link to="/" className="text-sm font-semibold text-brand-700">
        ← Social Book
      </Link>
      <h1 className="mt-6 font-serif text-4xl font-semibold text-brand-700">{title}</h1>
      <p className="mt-2 text-sm text-stone-500">Last updated {LEGAL_UPDATED}</p>
      <p className="mt-6 text-lg text-stone-700">{intro}</p>
      <div className="mt-8 flex flex-col gap-8 text-stone-700 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-stone-900 [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
        {children}
      </div>
      <LegalLinks className="mt-12 border-t border-stone-200 pt-6" />
    </div>
  )
}

/** Small footer links to both pages, used on the sign-in screen and the profile page. */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <p className={`flex justify-center gap-4 text-xs text-stone-500 ${className}`}>
      <Link to="/privacy" className="underline underline-offset-2 hover:text-stone-700">
        Privacy policy
      </Link>
      <Link to="/terms" className="underline underline-offset-2 hover:text-stone-700">
        Terms of service
      </Link>
    </p>
  )
}

export function Privacy() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="Social Book is a place to track your reading, share favourite lines and swap books with friends. This page explains, in plain words, what we collect, why, and what you can do about it."
    >
      <section>
        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Your account.</strong> When you sign in with Google we receive your email address, your
            name and your profile picture. If you sign in with an email link, we only get your email address.
            We use these to create your account and show your name and picture to other readers.
          </li>
          <li>
            <strong>Your profile.</strong> The username, bio, favourite genres, reading goal and social
            handles (like Instagram or X) that you choose to add.
          </li>
          <li>
            <strong>Your reading.</strong> The books on your shelves and lists, your daily reading logs, pages
            read, streaks, ratings, reviews, notes and comments.
          </li>
          <li>
            <strong>Quotes and photos.</strong> Photos of pages and quotes you upload or type, and the posts
            you share with them.
          </li>
          <li>
            <strong>Social activity.</strong> Who you follow, who follows you, the books you recommend to
            friends and the ones they recommend to you, likes and comments.
          </li>
          <li>
            <strong>Imports.</strong> Links to YouTube Shorts or Instagram Reels, screenshots and text you
            paste in so we can find the books they mention, and any Goodreads or StoryGraph export file you
            upload.
          </li>
        </ul>
        <p>
          We do not collect your contacts, your location or your Google Drive, Gmail or other Google data.
        </p>
      </section>

      <section>
        <h2>How we use it</h2>
        <ul>
          <li>
            To run the app: save your logs and shelves, show your feed and profile, and deliver friend
            recommendations.
          </li>
          <li>
            To build your “For you” list, by matching books to what you have read and the genres you pick.
          </li>
          <li>To find books in the links, screenshots and text you import.</li>
          <li>To keep the app safe and fix problems.</li>
        </ul>
        <p>
          We do not sell your data, we do not show ads, and we do not share your data with advertisers. Data
          we receive from Google sign-in is used only to sign you in and show your profile, in line with the
          Google API Services User Data Policy, including its Limited Use requirements.
        </p>
      </section>

      <section>
        <h2>What other readers can see</h2>
        <p>
          Social Book is social, so your profile, reading posts, quote photos, shelves and lists can be seen
          by other signed-in readers. Your email address is never shown to anyone. Please don’t post anything
          in a quote photo or note that you wouldn’t want others to read.
        </p>
      </section>

      <section>
        <h2>Services we rely on</h2>
        <p>We use a few trusted services to run Social Book. They only get what they need to do their job:</p>
        <ul>
          <li>
            <strong>Supabase</strong> stores your account, reading data and photos, and handles sign-in.
          </li>
          <li>
            <strong>Netlify</strong> hosts the website.
          </li>
          <li>
            <strong>Google</strong> provides Google sign-in. Google’s Gemini service reads the links,
            screenshots and pasted text you choose to import, only to pick out book titles. Your reading logs,
            notes and quotes are never sent to it.
          </li>
          <li>
            <strong>YouTube, Open Library and Google Books</strong> give us video details and book information
            such as titles, authors and covers. We send them search terms and links, not your personal data.
          </li>
        </ul>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>
          We keep your data for as long as you have an account. When you delete your account, we delete your
          profile, reading data, posts and photos within 30 days, apart from anything we must keep by law.
        </p>
      </section>

      <section>
        <h2>Your choices</h2>
        <ul>
          <li>
            You can edit or delete your logs, posts, quotes, shelves and profile details in the app at any
            time.
          </li>
          <li>
            You can ask for a copy of your data, or ask us to delete your account and everything in it, by
            emailing {mail}. We’ll reply within 30 days.
          </li>
          <li>
            You can remove Social Book’s access to your Google account at any time from your Google Account
            settings, under Security, Third-party apps.
          </li>
        </ul>
      </section>

      <section>
        <h2>Children</h2>
        <p>Social Book is not meant for children under 13, and we don’t knowingly collect their data.</p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          If we change this policy we’ll update the date at the top, and tell you in the app if the change is
          important.
        </p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>Questions or requests about your privacy? Email {mail}.</p>
      </section>
    </LegalPage>
  )
}

export function Terms() {
  return (
    <LegalPage
      title="Terms of service"
      intro="These terms are the ground rules for using Social Book. By creating an account or using the app, you agree to them. We’ve kept them short and readable."
    >
      <section>
        <h2>Your account</h2>
        <p>
          You need to be at least 13 to use Social Book. Keep your sign-in safe; you’re responsible for what
          happens on your account. Please give a real name or a username that doesn’t pretend to be someone
          else.
        </p>
      </section>

      <section>
        <h2>Be a good reader to others</h2>
        <p>When you use Social Book, please don’t:</p>
        <ul>
          <li>Harass, bully, threaten or impersonate anyone.</li>
          <li>Post hateful, sexually explicit, violent or illegal content.</li>
          <li>Spam, scrape the app, or use bots or fake accounts.</li>
          <li>Try to break, overload or get around the security of the app.</li>
          <li>
            Post whole chapters or large parts of a book. Short quotes are welcome; copying a book is not.
          </li>
        </ul>
      </section>

      <section>
        <h2>Your content</h2>
        <p>
          The logs, notes, reviews, quote photos and other things you post stay yours. By posting them, you
          give us permission to store them and show them to other readers in the app, only so we can run
          Social Book. This permission ends when you delete the content or your account.
        </p>
        <p>
          Only post photos and text you have the right to share. Book quotes belong to their authors and
          publishers, so keep them short and give credit to the book.
        </p>
        <p>
          We may remove content that breaks these terms. If you think something on Social Book breaks the
          rules or your rights, tell us at {mail}.
        </p>
      </section>

      <section>
        <h2>Recommendations and book information</h2>
        <p>
          Book details come from public sources like Open Library and Google Books, and recommendations are
          made automatically. They may sometimes be wrong or miss the mark. Books you import from Shorts,
          Reels or screenshots are our best guess, so check them before you rely on them.
        </p>
      </section>

      <section>
        <h2>No warranty</h2>
        <p>
          Social Book is a free project offered “as is” and “as available”. We work hard to keep it running
          and your data safe, but we can’t promise it will always be available, error free or that data will
          never be lost. To the fullest extent the law allows, we are not liable for any indirect or
          consequential loss from using the app.
        </p>
      </section>

      <section>
        <h2>Ending your account</h2>
        <p>
          You can stop using Social Book at any time, and ask us to delete your account by emailing {mail}. We
          may suspend or close an account that breaks these terms or puts other readers or the app at risk. We
          may also change or shut down the app, and will try to give notice first so you can ask for a copy of
          your data.
        </p>
      </section>

      <section>
        <h2>Changes to these terms</h2>
        <p>
          We may update these terms from time to time. We’ll change the date at the top, and if you keep using
          Social Book after that, the new terms apply.
        </p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          Questions about these terms? Email {mail}. Our{' '}
          <Link to="/privacy" className="font-medium text-brand-700 underline underline-offset-2">
            privacy policy
          </Link>{' '}
          explains how we handle your data.
        </p>
      </section>
    </LegalPage>
  )
}
