// src/renderer/notifications/NotificationLayer.jsx
import React, { useMemo } from "react";
import { createPortal } from "react-dom";
import { useNotificationStore } from "../stores/useNotificationStore";
import { mixHexColors } from "../utils/colors";
import { useStateStore } from "../stores/useStateStore";
import { Icon, Row } from "../common/dom";
import { motion } from "framer-motion";



function NotificationCard({ notification, onClose, colors, index }) {

    const color = useMemo(() => {
        switch (notification.type) {
            case 'success':
                return colors?.green;
            case 'error':
                return colors?.red;
            case 'warning':
                return colors?.yellow;
            default:
                return colors?.text;
        }
    }, [notification.type, colors]);
        
    const getNotificationStyles = (type) => {
        const baseStyles = {
            padding: '2px 10px',
            gap: 5,
            borderRadius: '6px',
            border: '1px solid',
            maxWidth: '400px',
            minWidth: '200px',
            cursor: 'pointer',
            alignItems: 'center',
        };

        switch(type) {
        case 'success':
            return { ...baseStyles, backgroundColor: `${mixHexColors(colors?.green, colors?.bg, 85)}cc`, borderColor: colors?.green, color: colors?.green };
        case 'error':
            return { ...baseStyles, backgroundColor: `${mixHexColors(colors?.red, colors?.bg, 85)}cc`, borderColor: colors?.red, color: colors?.red };
        case 'warning':
            return { ...baseStyles, backgroundColor: `${mixHexColors(colors?.yellow, colors?.bg, 85)}cc`, borderColor: colors?.yellow, color: colors?.yellow };
        default:
            return { ...baseStyles, backgroundColor: colors?.bg, borderColor: colors?.border, color: colors?.text };
        }
    };


    const icon = useMemo(() => {
        switch(notification.type) {
            case 'success':
                return 'check';
            case 'error':
                return 'cross';
            case 'warning':
                return 'warning';
            default:
                return 'info';
        }
    }, [notification.type]);

    return <motion.div
    
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.2, delay: index * 0.1 }}
    >

        <Row 
            style={getNotificationStyles(notification.type)}
            onClick={() => onClose(notification.id)}>
            <Icon value={icon}color={color} />
            <div>
                {notification.message}
            </div>
        </Row>
    </motion.div>
}




const style = {
    position: 'fixed',
    bottom: '20px',
    left: '20px',
    zIndex: 10000,
    pointerEvents: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 5
}

export default function NotificationLayer({ colors }) {
  const notifications = useNotificationStore(s => s.notifications);
  const removeNotification = useNotificationStore(s => s.removeNotification);
  const appFont = useStateStore((s) => s.state?.ui?.fontFamily || 'Rajdhani');
  const root = document.getElementById("notification-root");



  const _style = useMemo(() => {
    return {
        ...style,
        fontFamily: appFont
    }
  }, [appFont]);

  
  
  if (!root || !notifications.length) return null;



  return createPortal(
    <motion.div style={_style}
    >
      {notifications.map((notification, index) => (
        <NotificationCard
          key={notification.id}
          index={index}
          notification={notification}
          onClose={removeNotification}
          colors={colors}
        />
      ))}
    </motion.div>,
    root
  );
}