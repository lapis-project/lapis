export default defineEventHandler((event) => {
	const { pathname, search } = getRequestURL(event);
	return sendRedirect(event, `/de${pathname}${search}`, 302);
});
