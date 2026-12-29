import { Outlet } from '@tanstack/react-router';
import { Box } from 'styled-system/jsx';
import { css } from '#/styled-system/css';

const backdropClass = css({
  position: 'fixed',
  inset: 0,
  zIndex: 0,
});

export function CandidateRoot() {
  return (
    <>
      <Box className={backdropClass} aria-hidden="true">
        <Box className="app-container">
          <Box className="horizon">
            <Box className="horizon-grid" />
          </Box>
        </Box>
      </Box>
      <Outlet />
    </>
  );
}
