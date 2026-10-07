import { useTheme } from '../themes/ThemeContext';
import { IconMoon, IconSun } from './icons';

export function ThemeToggle() {
    const { theme, toggleTheme } = useTheme();
    const nextLabel = theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro';

    return (
        <button
            className="button secondary iconButton"
            type="button"
            onClick={toggleTheme}
            aria-label={nextLabel}
            aria-pressed={theme === 'dark'}
            title={nextLabel}
        >
            {theme === 'light' ? <IconMoon /> : <IconSun />}
        </button>
    );
}
