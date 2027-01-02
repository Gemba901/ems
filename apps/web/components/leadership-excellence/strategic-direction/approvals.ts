/** Each approver carries an equal share; the direction is approved at 100%. */
export function approvalProgress(approvers: { approved: boolean }[]) {
  const total = approvers.length;
  const approved = approvers.filter((a) => a.approved).length;
  return {
    approved,
    total,
    percent: total ? Math.round((approved / total) * 100) : 0,
    share: total ? Math.round((100 / total) * 10) / 10 : 0,
  };
}

/** "Amina", "Amina and Ben", "Amina, Ben and Chen". */
export function joinNames(names: string[]) {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
