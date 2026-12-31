import { Link as To } from 'react-router';

const FACTS = [
  ['When you open a short link', 'AeroLink counts the click. On the owner of this site’s own links, such as the ones on their resume, it also notes the time, IP address, rough location, browser, and where the click came from.'],
  ['On the pages those links open', 'If the page is one of the owner’s own projects, it notes how long it was in view and how many clicks and scrolls there were. Not what you typed or clicked.'],
  ['How long it is kept', 'IP addresses are erased after 90 days. Nothing is sold, shared or used for ads.'],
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
