import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import type { Character, Season, SeasonCast } from '@/lib/types';
import { findSeasonBySlug, seasonColors, seasonDisplayName } from '@/lib/seasons';
import { storyGroupId } from '@/lib/stories';
import SignalLost from '@/components/SignalLost';
import EpisodeList from '@/components/archives/EpisodeList';
import PersonaStampPanel from '@/components/transcript/PersonaStampPanel';
import CastAvatar from '@/components/characters/CastAvatar';
import styles from './season.module.scss';

interface Props {
    params: Promise<{ season: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { season: slug } = await params;
    try {
        const seasons = await api<Season[]>('/seasons');
        const season = findSeasonBySlug(seasons, slug);
        return { title: season ? seasonDisplayName(season.title) : 'Archives' };
    } catch {
        return { title: 'Archives' };
    }
}

function formatMonthYear(iso: string): string {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export default async function SeasonPage({ params }: Props) {
    const { season: slug } = await params;

    let seasons: Season[];
    try {
        seasons = await api<Season[]>('/seasons');
    } catch {
        return (
            <main className={styles.main}>
                <SignalLost />
            </main>
        );
    }

    const season = findSeasonBySlug(seasons, slug);
    if (!season) notFound();

    // No cheap "who speaks in this season" data at this level (that'd mean
    // fetching every episode's messages) — offer every character instead,
    // same fallback the plan calls for. Only signed-in readers see the
    // persona panel, so only they need the list, and only names (lite). A
    // failed fetch just empties the picker rather than taking down the page.
    const [characters, cast] = await Promise.all([
        getSessionUser().then((user) =>
            user ? api<Pick<Character, 'id' | 'name'>[]>('/characters?lite=true').catch(() => []) : []
        ),
        // A failed fetch just leaves out the roster
        api<SeasonCast>(`/seasons/${encodeURIComponent(season.slug)}/cast`).catch(() => null),
    ]);
    const characterOptions = [...characters]
        .map((c) => ({ id: c.id, name: c.name }))
        .sort((a, b) => a.name.localeCompare(b.name));

    const episodes = [...(season.episodes ?? [])].sort((a, b) => a.episode_no - b.episode_no);
    const stories = season.stories ?? [];
    const playerCharacters = cast?.characters ?? [];
    const colors = seasonColors(season.title);
    const style = {
        '--season': colors.primary,
        '--season-2': colors.secondary,
        '--scan-accent': colors.primary,
    } as React.CSSProperties;

    const playedDates = episodes
        .map((e) => e.playedDate)
        .filter((d): d is string => d !== null)
        .sort();
    const dateRange =
        playedDates.length > 0
            ? `${formatMonthYear(playedDates[0])} — ${formatMonthYear(playedDates[playedDates.length - 1])}`
            : null;

    return (
        <main className={styles.main} style={style}>
            <nav className={styles.breadcrumb}>
                <Link href='/archives'>← all archives</Link>
            </nav>

            <header className={styles.header}>
                <h1 className={styles.title}>{seasonDisplayName(season.title)}</h1>
                <p className='pixel-label'>
                    {episodes.length} episode{episodes.length === 1 ? '' : 's'}
                    {dateRange && <>, recorded {dateRange}</>}
                </p>
            </header>

            {playerCharacters.length > 0 && (
                <section className={styles.cast} aria-labelledby='player-characters'>
                    <h2 id='player-characters' className={styles.castHeading}>
                        Player characters
                    </h2>
                    {/* most active first; each episode page shows the ones that led it */}
                    <ul className={styles.castAvatars}>
                        {playerCharacters.map((c) => (
                            <li key={c.id}>
                                <CastAvatar character={c} />
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {episodes.length > 0 && (
                <PersonaStampPanel scope='season' scopeTitle={season.title} characters={characterOptions} />
            )}

            {episodes.length > 0 && (
                <EpisodeList
                    seasonSlug={season.slug}
                    episodes={episodes.map((e) => ({
                        episode_no: e.episode_no,
                        title: e.title,
                        summary: e.summary,
                        playedDate: e.playedDate,
                        slug: e.slug,
                        reconstructed: e.reconstructed,
                    }))}
                />
            )}

            {stories.length > 0 && (
                <p className={styles.pointer}>
                    <Link href={`/stories#${storyGroupId(seasonDisplayName(season.title))}`} className='pixel-label pixel-center'>
                        {stories.length} {season.title} short stor{stories.length === 1 ? 'y lives' : 'ies live'} in
                        Stories →
                    </Link>
                </p>
            )}
        </main>
    );
}
