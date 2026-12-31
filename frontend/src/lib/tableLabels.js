/**
 * Copies each column heading onto its cells as data-label, so the small-screen
 * stylesheet can show tables as stacked cards. Returns a cleanup function.
 */
export function watchTableLabels(root) {
  const apply = () => {
    root.querySelectorAll('table.table').forEach((table) => {
      const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
      table.querySelectorAll('tbody tr').forEach((tr) => {
        [...tr.children].forEach((td, i) => {
          if (td.dataset.label !== heads[i]) td.dataset.label = heads[i] || '';
        });
      });
    });
  };
  apply();
  const observer = new MutationObserver(apply);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
}
