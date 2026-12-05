import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import type { Story } from '@/lib/types';
import { bookmarkChapters, chapterSlug, countVoices, fetchAllLines, formatWords, slimStoryChapter, storyColors } from '@/lib/stories';
import { recordView } from '@/lib/views';
import SignalLost from '@/components/SignalLost';
import StoryReader from '@/components/story/StoryReader';
import ChoiceJump from '@/components/story/ChoiceJump';
import BookmarkJump from '@/components/story/BookmarkJump';
import styles from './story-page.module.scss';
import DeleteStoryButton from '@/components/story/DeleteStoryButton';
import StoryShelfControl from '@/components/story/StoryShelfControl';
import StoryByline from '@/components/story/StoryByline';
import StoryBlurb from '@/components/story/StoryBlurb';
import StoryPublishedDate from '@/components/story/StoryPublishedDate';
import OwnerControl from '@/components/admin/OwnerControl';

interface Props {
    params: Promise<{ slug: string }>;
}

// Content comes from the live API — render per-request, not at build time
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { slug } = await params;
    try {
        const story = await api<Story>(`/stories/${encodeURIComponent(slug)}`);
        return { title: story.title, description: story.blurb ?? undefined };
    } catch {
        return { title: 'Stories' };
    }
}

export default async function StoryPage({ params }: Props) {
    const { slug } = await params;

    let story: Story;
    try {
        story = await api<Story>(`/stories/${encodeURIComponent(slug)}`);
    } catch (error) {
        if (error instanceof ApiError && error.httpStatus === 404) notFound();
        return (
            <main className={styles.main}>
                <SignalLost />
            </main>
        );
    }

    await recordView('story', slug);

    const chapters = [...(story.chapters ?? [])].sort((a, b) => a.chapter_no - b.chapter_no);
    const colors = storyColors(story);
    const style = {
        '--story': colors.primary,
        '--story-2': colors.secondary,
        '--scan-accent': colors.primary,
    } as React.CSSProperties;

    // Single-chapter stories read on one page, straight through
    if (chapters.length === 1) {
        const { lines, characters } = await fetchAllLines(slug, chapters[0].chapter_no);
        const data = slimStoryChapter(slug, chapters[0].chapter_no, story.format, lines, characters);
        const choices = data.lines.filter((l) => l.type === 'ACTION').map((l) => ({ no: l.no, text: l.text }));
        const voices = countVoices(data);

        return (
            <main className={styles.main} style={style}>
                <nav className={styles.breadcrumb}>
                    <Link href='/stories'>← all stories</Link>
                    {choices.length > 0 && <ChoiceJump choices={choices} />}
                </nav>

                <header className={styles.header}>
                    <h1 className={styles.title}>{story.title}</h1>
                    <StoryByline authors={story.authors} />
                    <div className={styles.metaRow}>
                        <p className='pixel-label'>
                            {formatWords(story.wordCount ?? 0)}
                            {choices.length > 0 && <>, {choices.length} choices</>}
                            {voices > 0 && <>, {voices} voices</>}
                        </p>
                        <BookmarkJump slug={slug} chapters={bookmarkChapters(slug, chapters)} here={chapters[0].chapter_no} />
                    </div>
                    <StoryPublishedDate slug={story.slug} publishedDate={story.publishedDate} authorIds={(story.authors ?? []).map((a) => a.id)} />
                    <StoryBlurb slug={story.slug} blurb={story.blurb ?? null} authorIds={(story.authors ?? []).map((a) => a.id)} className={styles.summary} />
                    <div className={styles.adminActions}>
                        <DeleteStoryButton slug={story.slug} redirectTo='/stories' />
                        <StoryShelfControl slug={story.slug} canon={story.canon ?? true} seasonTitle={story.season?.title ?? null} />
                        <OwnerControl kind='story' id={story.id} ownerIds={(story.authors ?? []).map((a) => a.id)} />
                    </div>
                </header>

                <StoryReader data={data} canDelete authorIds={(story.authors ?? []).map((a) => a.id)} />

                <footer className={styles.footer}>
                    <span className='pixel-label'>end of story <span className='pixel-glyph' aria-hidden>⌁</span> signal terminates here</span>
                </footer>
            </main>
        );
    }

    // Multi-chapter stories get a table of contents
    return (
        <main className={styles.main} style={style}>
            <nav className={styles.breadcrumb}>
                <Link href='/stories'>← all stories</Link>
            </nav>

            <header className={styles.header}>
                <h1 className={styles.title}>{story.title}</h1>
                <StoryByline authors={story.authors} />
                <div className={styles.metaRow}>
                    <p className='pixel-label'>
                        {chapters.length} chapters, {formatWords(story.wordCount ?? 0)}
                    </p>
                    <BookmarkJump slug={slug} chapters={bookmarkChapters(slug, chapters)} />
                </div>
                <StoryPublishedDate slug={story.slug} publishedDate={story.publishedDate} authorIds={(story.authors ?? []).map((a) => a.id)} />
                <StoryBlurb slug={story.slug} blurb={story.blurb ?? null} authorIds={(story.authors ?? []).map((a) => a.id)} className={styles.summary} />
                <div className={styles.adminActions}>
                    <DeleteStoryButton slug={story.slug} redirectTo='/stories' />
                    <StoryShelfControl slug={story.slug} canon={story.canon ?? true} seasonTitle={story.season?.title ?? null} />
                </div>
            </header>

            <ol className={styles.toc}>
                {chapters.map((chapter) => (
                    <li key={chapter.id}>
                        <Link href={`/stories/${slug}/${chapterSlug(chapter)}`} className={styles.tocLink}>
                            <span className={styles.tocNo}>{chapter.chapter_no}</span>
                            <span className={styles.tocTitle}>{chapter.title ?? `Chapter ${chapter.chapter_no}`}</span>
                            <span className={styles.tocMeta}>
                                {formatWords(chapter.wordCount ?? 0)}
                            </span>
                        </Link>
                    </li>
                ))}
            </ol>
        </main>
    );
}
