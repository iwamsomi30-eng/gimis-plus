-- Run AFTER you have created your own account (Authentication > Users > Add user > Auto Confirm).
-- The password is typed there by you. It is never written in the code.
update public.profiles set role = 'superadmin', active = true
where email = 'blacksmithmusic19@gmail.com';
select email, role from public.profiles where role = 'superadmin';   -- must show one row
