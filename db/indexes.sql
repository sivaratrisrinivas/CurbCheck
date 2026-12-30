-- Built after loading; far faster than maintaining them row by row.
create index if not exists complaints_car  on complaints (make, model, year);
create index if not exists complaints_bits on complaints using hnsw (bits bit_hamming_ops);
analyze complaints;
