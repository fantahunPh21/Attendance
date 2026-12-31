import { useState } from 'react';

/** Employee <select> with a filter box, for long staff lists. */
export function EmployeeSelect({ id, employees }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = employees.filter((e) =>
    `${e.name} ${e.employee_no || ''} ${e.zk_userid || ''}`.toLowerCase().includes(q)
  );

  return (
    <>
      <input
        type="search"
        className="input"
        aria-label="Search employees"
        placeholder="Type a name, HR no, or badge code"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      />
      <select id={id} name="employee_id" className="select" required>
        {matches.length === 0 && <option value="">No matching employee</option>}
        {matches.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
            {e.zk_userid ? ` (${e.zk_userid})` : ''}
          </option>
        ))}
      </select>
    </>
  );
}
