/** Two in five cases stay unseen while the judge's prompt is being changed. Fixed by id, spread over every group. */
export const heldOut = (id: string) => [2, 4].includes(Number(id.split("-").at(-1)) % 5);
