import type { Metadata } from 'next';
import { api } from '@/lib/api';
import type { Item } from '@/lib/types';
import { getSessionUser } from '@/lib/auth';
import SignalLost from '@/components/SignalLost';
import ActionChip from '@/components/editor/ActionChip';
import ItemIndex from '@/components/items/ItemIndex';
import styles from './items.module.scss';

export const metadata: Metadata = {
    title: 'Items',
};

export const dynamic = 'force-dynamic';

export default async function ItemsPage() {
    const user = await getSessionUser();
    let items: Item[];
    try {
        items = await api<Item[]>('/items');
    } catch {
        return (
            <main className={styles.main}>
                <SignalLost />
            </main>
        );
    }

    const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name));

    return (
        <main className={styles.main}>
            <header className={styles.header}>
                <h1>Items</h1>
                <p className='pixel-label pixel-center'>{items.length} lore entries in the vault</p>
                {user && (
                    <div className='pixel-center'>
                        <ActionChip href='/items/new' label='+ log a recovered effect' />
                    </div>
                )}
            </header>
            <ItemIndex
                items={sorted.map((item) => ({
                    id: item.id,
                    name: item.name,
                    itemType: item.itemType,
                    image: item.image,
                    slug: item.slug,
                }))}
            />
        </main>
    );
}
