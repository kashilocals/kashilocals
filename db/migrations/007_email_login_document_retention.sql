-- 007: visitors log in by email only, and ID documents are deleted 30 days after the ride.
--
-- Email only: logging in with a code sent to the email proves it is the visitor's, and only a
-- logged-in visitor can book. The WhatsApp number is now a contact detail typed in with a booking,
-- not a login, so two accounts may give the same number (a family sharing one phone, or someone
-- who used to log in by phone and now logs in by email).
alter table customers drop constraint if exists customers_whatsapp_key;
create index if not exists customers_whatsapp_idx on customers (whatsapp);

-- Phone logins end. Bookings made with them stay, with the number, for the team.
delete from customer_sessions s using customers c where c.id = s.customer_id and c.email is null;

-- ID documents: 30 days after every line of a request has ended (returned, settled or cancelled),
-- the Aadhaar and licence files are emptied. The record stays (which document, its file name,
-- whether it was verified and by whom) and purged_at says when the file was deleted.
alter table request_documents add column purged_at timestamptz;
