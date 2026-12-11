import 'package:flutter/material.dart';

class StudentNotificationModel {
  final String id;
  final String title;
  final String message;
  final String category;
  final bool isUnread;

  const StudentNotificationModel({
    required this.id,
    required this.title,
    required this.message,
    required this.category,
    required this.isUnread,
  });
}

/// Screen 5 — Notification Badge
class NotificationBadge extends StatelessWidget {
  final int unreadCount;
  final Widget child;

  const NotificationBadge({super.key, required this.unreadCount, required this.child});

  @override
  Widget build(BuildContext context) {
    return Badge(
      isLabelVisible: unreadCount > 0,
      label: Text('$unreadCount'),
      child: child,
    );
  }
}

/// Screen 1 — Notification Inbox
class NotificationInboxScreen extends StatelessWidget {
  final List<StudentNotificationModel> notifications;
  final ValueChanged<StudentNotificationModel> onOpenDetail;
  final ValueChanged<String> onMarkRead;

  const NotificationInboxScreen({
    super.key,
    required this.notifications,
    required this.onOpenDetail,
    required this.onMarkRead,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Notification Inbox')),
      body: notifications.isEmpty
          ? const Center(child: Text('No notifications yet'))
          : ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: notifications.length,
              itemBuilder: (context, index) {
                final item = notifications[index];
                return Card(
                  child: ListTile(
                    leading: Icon(
                      item.isUnread ? Icons.mark_email_unread : Icons.mark_email_read,
                    ),
                    title: Text(item.title),
                    subtitle: Text(item.category),
                    trailing: item.isUnread
                        ? TextButton(
                            onPressed: () => onMarkRead(item.id),
                            child: const Text('Read'),
                          )
                        : null,
                    onTap: () => onOpenDetail(item),
                  ),
                );
              },
            ),
    );
  }
}

/// Screen 2 — Notification Details
class NotificationDetailsScreen extends StatelessWidget {
  final StudentNotificationModel notification;
  final VoidCallback? onOpenRelated;

  const NotificationDetailsScreen({
    super.key,
    required this.notification,
    this.onOpenRelated,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(notification.category)),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(notification.title, style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 12),
            Text(notification.message),
            const SizedBox(height: 24),
            if (onOpenRelated != null)
              FilledButton(
                onPressed: onOpenRelated,
                child: const Text('Open Related Activity'),
              ),
          ],
        ),
      ),
    );
  }
}

/// Screen 3 — Announcements
class AnnouncementsScreen extends StatelessWidget {
  final List<String> announcements;

  const AnnouncementsScreen({super.key, required this.announcements});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Announcements')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: announcements.map((a) => Card(child: ListTile(title: Text(a)))).toList(),
      ),
    );
  }
}

/// Screen 4 — Notification Settings
class NotificationSettingsScreen extends StatelessWidget {
  final bool pushEnabled;
  final bool emailEnabled;
  final ValueChanged<bool> onTogglePush;
  final ValueChanged<bool> onToggleEmail;

  const NotificationSettingsScreen({
    super.key,
    required this.pushEnabled,
    required this.emailEnabled,
    required this.onTogglePush,
    required this.onToggleEmail,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Notification Settings')),
      body: ListView(
        children: [
          SwitchListTile(
            title: const Text('Push Notifications'),
            value: pushEnabled,
            onChanged: onTogglePush,
          ),
          SwitchListTile(
            title: const Text('Email Notifications'),
            value: emailEnabled,
            onChanged: onToggleEmail,
          ),
          const ListTile(
            title: Text('Security Alerts'),
            subtitle: Text('Always enabled per platform security policy'),
          ),
        ],
      ),
    );
  }
}
