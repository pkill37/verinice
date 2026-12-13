import './style.css';
export const metadata = { title: 'HDL Explorer', description: 'A workspace for learning digital design.' };
export default function Layout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html> }
