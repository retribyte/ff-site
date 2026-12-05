import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import type { Item } from '@/lib/types';
import { ITEM_TYPE_META } from '@/lib/lore';
import { getSessionUser } from '@/lib/auth';
import SignalLost from '@/components/SignalLost';
import ActionChip from '@/components/editor/ActionChip';
import WikiLink from '@/components/WikiLink';
import { wikiFacts, type WikiFieldSpec } from '@/lib/wiki';
import OwnerControl from '@/components/admin/OwnerControl';
import styles from './itemDetail.module.scss';
import UserLink from '@/components/UserLink';
import RichText from '@/components/RichText';
import { imageSrc } from '@/lib/images';

// Wiki fields pinned to the top of the infobox, in this order (with a label
// where the generated one reads badly); any other wiki field follows.
const ITEM_WIKI_ORDER: WikiFieldSpec[] = [
    'rarity',
    'use',
    'damage',
    'armor',
    'value',
    { field: 'market_value_free', label: 'Market Value' },
    'faction',
    { field: 'character', label: 'Used By' },
    'age',
    'location',
];

interface Props {
    params: Promise<{ id: string }>;
}

async function getItem(param: string): Promise<Item | null> {
    try {
        return await api<Item>(`/items/${param}`);
    } catch (error) {
        if (error instanceof ApiError && error.httpStatus === 404) return null;
        throw error;
    }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { id } = await params;
    try {
        const item = await getItem(id);
        return { title: item ? item.name : 'Items' };
    } catch {
        return { title: 'Items' };
    }
}

export default async function ItemPage({ params }: Props) {
    const { id: idParam } = await params;

    let item: Item | null;
    try {
        item = await getItem(idParam);
    } catch {
        return (
            <main className={styles.main}>
                <SignalLost />
            </main>
        );
    }
    if (!item) notFound();

    const user = await getSessionUser();
    const canEdit = user !== null && (user.role === 'ADMIN' || user.id === item.creatorId);

    const meta = ITEM_TYPE_META[item.itemType];

    const facts: [string, React.ReactNode][] = [['type', meta.label]];
    if (item.creator) facts.push(['recorded by', <UserLink key='creator' username={item.creator.username} icon={item.creator.icon} />]);

    facts.push(...wikiFacts(item.wiki, ITEM_WIKI_ORDER, facts.map(([label]) => label)));

    return (
        <main className={styles.main} style={{ '--type': meta.color } as React.CSSProperties}>
            <nav className={styles.breadcrumb}>
                <Link href='/items'>← recovered effects</Link>
            </nav>

            <div className={styles.layout}>
                <article className={styles.article}>
                    <div className={styles.nameRow}>
                        <h1 className={styles.name}>{item.name}</h1>
                        <WikiLink slug={item.slug} />
                        {canEdit && <ActionChip href={`/items/${item.slug}/edit`} label='edit ✎' />}
                    </div>
                    {user?.role === 'ADMIN' && (
                        <div className={styles.adminActions}>
                            <OwnerControl kind='item' id={item.id} ownerIds={[item.creatorId]} />
                        </div>
                    )}
                    <p className={styles.typeLine}>
                        <span className={styles.typeChip}>
                            <span className='pixel-glyph' aria-hidden>{meta.glyph}</span>{' '}{meta.label}
                        </span>
                    </p>

                    <RichText html={item.description} className={styles.description} />
                </article>

                <aside className={`pixel-panel ${styles.infobox}`}>
                    <div className={styles.infoboxHeader}>
                        {item.image ? (
                            <Image src={imageSrc(item.image)} alt={item.name} width={96} height={96} unoptimized />
                        ) : (
                            <span className={styles.infoboxGlyph} aria-hidden>
                                {meta.glyph}
                            </span>
                        )}
                    </div>
                    <dl className={styles.facts}>
                        {facts.map(([label, value]) => (
                            <div key={label} className={styles.fact}>
                                <dt>{label}</dt>
                                <dd>{value}</dd>
                            </div>
                        ))}
                    </dl>
                </aside>
            </div>
        </main>
    );
}
