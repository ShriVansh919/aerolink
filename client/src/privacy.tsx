import { Link as To } from 'react-router';

const FACTS = [
  ['When you open a short link', 'AeroLink counts the click and notes the time, your IP address, and your city and country. Whoever made the link can see these. On the owner of this site’s own links, such as the ones on their resume, it also notes your time zone, network, browser, language, and where the click came from.'],
  ['On the page it opens', 'If that page works with AeroLink, it notes how long it was in view. On the owner’s own projects it also notes how many clicks and scrolls there were, how far down you got, which of its pages you opened, and the size of your screen. Not what you typed or clicked.'],
  ['How long it is kept', 'Links made by others end after 30 days, and everything about their visits goes with them. On the owner’s links, IP addresses are erased after 90 days. Nothing is sold or used for ads.'],
  ['If you sign in', 'Google gives AeroLink your name and email address, and nothing else. They are used to keep your links yours.'],
];

export default function Privacy() {
  return (
    <main className="mx-auto max-w-[760px] px-6 py-16 md:py-24">
      <title>Privacy | AeroLink</title>
      <To to="/" className="rounded font-display text-xl font-semibold">
        AeroLink
      </To>
      <h1 className="mt-14 font-display text-6xl font-medium tracking-[-0.03em]">Privacy</h1>
      {FACTS.map(([title, text]) => (
        <section key={title} className="mt-10">
          <h2 className="font-display text-2xl font-medium">{title}</h2>
          <p className="mt-2 text-lg leading-relaxed text-pretty text-muted">{text}</p>
        </section>
      ))}
    </main>
  );
}
