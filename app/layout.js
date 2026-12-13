import './styles.css';
export const metadata = { title: '커튼', description: '화면 오른쪽 손잡이를 당겨 커튼을 닫으세요.' };
export default function Layout({ children }) {
  return <html lang="ko"><body>{children}</body></html>;
}
